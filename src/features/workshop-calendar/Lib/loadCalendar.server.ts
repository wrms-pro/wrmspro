import 'server-only'
import { withTenant } from '@/lib/tenant-db'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { safeTimeZone } from '@/lib/timezone'
import {
  defaultWeek,
  parseWeekHours,
  type ClosedPeriod,
  type Absence,
  type WorkshopCalendar,
} from './calendar'
import { resolveHolidayClosures, type HolidayCache, type HolidayChoices } from './holidays'
import { parseIcsCalendar } from './ics'

/**
 * Loads the complete workshop calendar for an organization.
 * Combines weekly opening hours, manual closures, public holidays,
 * external feed events, and technician absences.
 */
export async function loadWorkshopCalendar(
  organizationId: string,
  targetYear = new Date().getFullYear()
): Promise<WorkshopCalendar> {
  const [settingsRows, closureRows, absenceRows] = await withTenant(organizationId, async (tx) =>
    Promise.all([
      tx.appSetting.findMany({
        where: {
          organizationId,
          key: {
            in: [
              SETTING_KEYS.OPENING_HOURS,
              SETTING_KEYS.CLOSURES_ENABLED,
              SETTING_KEYS.TIMEZONE,
              SETTING_KEYS.HOLIDAY_CACHE,
              SETTING_KEYS.HOLIDAY_CHOICES,
              SETTING_KEYS.HOLIDAY_REGIONS,
              SETTING_KEYS.HOLIDAY_FEEDS,
            ],
          },
        },
      }),
      tx.workshopClosure.findMany({
        where: { organizationId },
        orderBy: { startDate: 'asc' },
      }),
      tx.technicianAbsence.findMany({
        where: { organizationId },
        orderBy: { startDate: 'asc' },
      }),
    ])
  )

  const settingsMap = new Map(settingsRows.map((s) => [s.key, s.value]))
  const timeZone = safeTimeZone(settingsMap.get(SETTING_KEYS.TIMEZONE), 'Australia/Sydney')
  const week = parseWeekHours(settingsMap.get(SETTING_KEYS.OPENING_HOURS), defaultWeek())
  const closuresEnabled = settingsMap.get(SETTING_KEYS.CLOSURES_ENABLED) !== 'false'

  const closures: ClosedPeriod[] = []

  // Add manual closures
  if (closuresEnabled) {
    for (const c of closureRows) {
      const sDate = c.startDate.toISOString().slice(0, 10)
      const eDate = c.endDate.toISOString().slice(0, 10)

      if (c.repeatsYearly) {
        // Expand yearly repeat to target year
        const sMonthDay = sDate.slice(5)
        const eMonthDay = eDate.slice(5)
        closures.push({
          name: c.name,
          source: 'closure',
          startDate: `${targetYear}-${sMonthDay}`,
          endDate: `${targetYear}-${eMonthDay}`,
          startTime: c.startTime,
          endTime: c.endTime,
        })
      } else {
        closures.push({
          name: c.name,
          source: 'closure',
          startDate: sDate,
          endDate: eDate,
          startTime: c.startTime,
          endTime: c.endTime,
        })
      }
    }

    // Add public holidays from cache
    let holidayCache: HolidayCache | null = null
    try {
      const raw = settingsMap.get(SETTING_KEYS.HOLIDAY_CACHE)
      if (raw) holidayCache = JSON.parse(raw)
    } catch {
      holidayCache = null
    }

    let holidayChoices: HolidayChoices = {}
    try {
      const raw = settingsMap.get(SETTING_KEYS.HOLIDAY_CHOICES)
      if (raw) holidayChoices = JSON.parse(raw)
    } catch {
      holidayChoices = {}
    }

    let regions: string[] = ['AU-NSW'] // Default to NSW if unspecified
    try {
      const raw = settingsMap.get(SETTING_KEYS.HOLIDAY_REGIONS)
      if (raw) regions = JSON.parse(raw)
    } catch {
      regions = ['AU-NSW']
    }

    const holidayClosures = resolveHolidayClosures(
      holidayCache,
      holidayChoices,
      regions,
      targetYear
    )
    closures.push(...holidayClosures)

    // Add external feeds
    try {
      const rawFeeds = settingsMap.get(SETTING_KEYS.HOLIDAY_FEEDS)
      if (rawFeeds) {
        const feeds = JSON.parse(rawFeeds) as Array<{ name?: string; cachedIcs?: string }>
        for (const f of feeds) {
          if (f.cachedIcs) {
            const parsed = parseIcsCalendar(f.cachedIcs, f.name || 'External Feed')
            closures.push(...parsed)
          }
        }
      }
    } catch {
      // Ignore corrupted feed cache
    }
  }

  // Format absences
  const absences: Absence[] = absenceRows.map((a) => ({
    id: a.id,
    technicianId: a.technicianId,
    startDate: a.startDate.toISOString().slice(0, 10),
    endDate: a.endDate.toISOString().slice(0, 10),
    startTime: a.startTime,
    endTime: a.endTime,
    reason: a.reason,
    note: a.note,
  }))

  return {
    timeZone,
    week,
    closures,
    absences,
  }
}
