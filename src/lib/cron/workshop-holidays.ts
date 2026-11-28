import { CronJob } from 'cron'
import { withTenant } from '@/lib/tenant-db'
import { forEachOrganization } from './for-each-organization'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import {
  fetchNagerHolidays,
  fallbackAustralianHolidays,
  type HolidayCache,
} from '@/features/workshop-calendar/Lib/holidays'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'

const log = logger.child({ job: 'workshop-holidays' })

async function refreshOrgHolidays(organizationId: string, cache: HolidayCache): Promise<void> {
  await withTenant(organizationId, async (tx) => {
    const member = await tx.organizationMember.findFirst({
      where: { organizationId },
      select: { userId: true },
    })
    const userId = member?.userId || 'system'

    await tx.appSetting.upsert({
      where: { organizationId_key: { organizationId, key: SETTING_KEYS.HOLIDAY_CACHE } },
      create: {
        userId,
        organizationId,
        key: SETTING_KEYS.HOLIDAY_CACHE,
        value: JSON.stringify(cache),
      },
      update: {
        value: JSON.stringify(cache),
      },
    })
  })
}

/** Refreshes Australian public holidays for current and upcoming year */
export async function runWorkshopHolidays(): Promise<void> {
  await withJobLease(
    'workshop-holidays',
    async () => {
      try {
        const currentYear = new Date().getFullYear()
        const nextYear = currentYear + 1

        const [curHolidays, nextHolidays] = await Promise.all([
          fetchNagerHolidays('AU', currentYear),
          fetchNagerHolidays('AU', nextYear),
        ])

        const cache: HolidayCache = {
          country: 'AU',
          fetchedAt: new Date().toISOString(),
          years: {
            [String(currentYear)]:
              curHolidays.length > 0 ? curHolidays : fallbackAustralianHolidays(currentYear),
            [String(nextYear)]:
              nextHolidays.length > 0 ? nextHolidays : fallbackAustralianHolidays(nextYear),
          },
        }

        const sweep = await forEachOrganization('workshop-holidays', async (organizationId) => {
          await refreshOrgHolidays(organizationId, cache)
        })

        log.info('Workshop public holidays refreshed', {
          currentYearCount: cache.years[String(currentYear)].length,
          nextYearCount: cache.years[String(nextYear)].length,
          orgCount: sweep.results.length,
        })
      } catch (error) {
        log.error('Workshop holidays refresh failed', { err: error })
      }
    },
    900000
  )
}

/** Daily 02:00 AEST scheduled job */
export function scheduleWorkshopHolidays() {
  const job = new CronJob('0 2 * * *', runWorkshopHolidays)
  job.start()
}
