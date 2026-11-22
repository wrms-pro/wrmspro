import { zonedDate, zonedDayKey } from '@/lib/timezone'

/**
 * Workshop calendar and availability engine.
 *
 * Defines opening hours, closed periods, public holidays, and technician absences.
 * Evaluates whether the workshop and technicians are open and available on any
 * given date/time across Australia/Sydney and other workshop timezones.
 */

export interface DayHours {
  open: boolean
  start: string
  end: string
}

/** Sunday is index 0, Saturday is index 6 (matches Date#getDay). */
export type WeekHours = DayHours[]

export type ClosureSource = 'closure' | 'holiday' | 'feed'

export interface ClosedPeriod {
  name: string
  source: ClosureSource
  startDate: string
  endDate: string
  startTime?: string | null
  endTime?: string | null
}

export const ABSENCE_REASONS = ['holiday', 'sick', 'training', 'other'] as const
export type AbsenceReason = (typeof ABSENCE_REASONS)[number]

export interface Absence {
  id: string
  technicianId: string
  startDate: string
  endDate: string
  startTime?: string | null
  endTime?: string | null
  reason: AbsenceReason | string
  note?: string | null
}

export interface WorkshopCalendar {
  timeZone: string
  week: WeekHours
  closures: ClosedPeriod[]
  absences: Absence[]
}

export interface Interval {
  start: Date
  end: Date
}

export const DEFAULT_DAY_START = '08:00'
export const DEFAULT_DAY_END = '17:00'

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

export function isTime(value: unknown): value is string {
  return typeof value === 'string' && TIME.test(value)
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const back = new Date(Date.UTC(y, m - 1, d))
  return back.getUTCFullYear() === y && back.getUTCMonth() === m - 1 && back.getUTCDate() === d
}

export function defaultWeek(
  start = DEFAULT_DAY_START,
  end = DEFAULT_DAY_END,
  includeWeekends = false
): WeekHours {
  return Array.from({ length: 7 }, (_, weekday) => ({
    open: includeWeekends || (weekday >= 1 && weekday <= 5),
    start,
    end,
  }))
}

export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

export function parseWeekHours(raw: string | null | undefined, fallback: WeekHours = defaultWeek()): WeekHours {
  if (!raw) return fallback
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return fallback
  }
  if (!Array.isArray(parsed) || parsed.length !== 7) return fallback
  return parsed.map((day, weekday) => {
    const base = fallback[weekday]
    if (!day || typeof day !== 'object') return base
    const d = day as Partial<DayHours>
    const start = isTime(d.start) ? d.start : base.start
    const end = isTime(d.end) ? d.end : base.end
    const sane = minutesOf(start) < minutesOf(end)
    return {
      open: Boolean(d.open) && sane,
      start: sane ? start : base.start,
      end: sane ? end : base.end,
    }
  })
}

export function weekSpan(week: WeekHours): { start: string; end: string } {
  const open = week.filter((d) => d.open)
  const days = open.length > 0 ? open : week
  const start = days.reduce((a, d) => (minutesOf(d.start) < minutesOf(a) ? d.start : a), '23:59')
  const end = days.reduce((a, d) => (minutesOf(d.end) > minutesOf(a) ? d.end : a), '00:00')
  return { start, end }
}

function partsOf(key: string): [number, number, number] {
  const [y, m, d] = key.split('-').map(Number)
  return [y, m, d]
}

export function addDays(key: string, days: number): string {
  const [y, m, d] = partsOf(key)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

export function weekdayOf(key: string): number {
  const [y, m, d] = partsOf(key)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function daysBetween(from: string, to: string): number {
  const [y1, m1, d1] = partsOf(from)
  const [y2, m2, d2] = partsOf(to)
  const a = Date.UTC(y1, m1 - 1, d1)
  const b = Date.UTC(y2, m2 - 1, d2)
  return Math.round((b - a) / 86_400_000)
}

export function dateKeyOf(date: Date, timeZone: string): string {
  return zonedDayKey(date, timeZone)
}

/** Evaluates whether a date key falls inside a closed period. */
export function isCoveredByClosure(dateKey: string, closure: ClosedPeriod): boolean {
  return dateKey >= closure.startDate && dateKey <= closure.endDate
}

/**
 * Checks whether the workshop is open on a given date key.
 * If closed by schedule or full-day closure, returns false.
 */
export function isWorkshopOpenOnDay(
  dateKey: string,
  calendar: WorkshopCalendar
): { open: boolean; reason?: string } {
  const weekday = weekdayOf(dateKey)
  const daySchedule = calendar.week[weekday]
  if (!daySchedule || !daySchedule.open) {
    return { open: false, reason: 'Regular closed day' }
  }

  for (const c of calendar.closures) {
    if (isCoveredByClosure(dateKey, c)) {
      // If full-day closure (no startTime or endTime)
      if (!c.startTime && !c.endTime) {
        return { open: false, reason: c.name }
      }
    }
  }

  return { open: true }
}

/**
 * Computes open working intervals on a given date key in workshop local time.
 */
export function getOpenIntervalsOnDay(
  dateKey: string,
  calendar: WorkshopCalendar
): Interval[] {
  const weekday = weekdayOf(dateKey)
  const daySchedule = calendar.week[weekday]
  if (!daySchedule || !daySchedule.open) return []

  const [y, m, d] = partsOf(dateKey)
  const [sh, sm] = daySchedule.start.split(':').map(Number)
  const [eh, em] = daySchedule.end.split(':').map(Number)

  let openStart = zonedDate(y, m, d, sh, sm, calendar.timeZone)
  let openEnd = zonedDate(y, m, d, eh, em, calendar.timeZone)

  for (const c of calendar.closures) {
    if (isCoveredByClosure(dateKey, c)) {
      if (!c.startTime && !c.endTime) {
        return [] // Entire day closed
      }

      const isStartDay = c.startDate === dateKey
      const isEndDay = c.endDate === dateKey

      if (isStartDay && isEndDay && c.startTime && c.endTime) {
        const [csh, csm] = c.startTime.split(':').map(Number)
        const [ceh, cem] = c.endTime.split(':').map(Number)
        const cStart = zonedDate(y, m, d, csh, csm, calendar.timeZone)
        const cEnd = zonedDate(y, m, d, ceh, cem, calendar.timeZone)

        if (cStart <= openStart && cEnd >= openEnd) return []
        if (cStart > openStart && cEnd >= openEnd) {
          openEnd = cStart
        } else if (cStart <= openStart && cEnd < openEnd) {
          openStart = cEnd
        }
      } else if (isStartDay && c.startTime) {
        const [csh, csm] = c.startTime.split(':').map(Number)
        const cStart = zonedDate(y, m, d, csh, csm, calendar.timeZone)
        if (cStart <= openStart) return []
        if (cStart < openEnd) openEnd = cStart
      } else if (isEndDay && c.endTime) {
        const [ceh, cem] = c.endTime.split(':').map(Number)
        const cEnd = zonedDate(y, m, d, ceh, cem, calendar.timeZone)
        if (cEnd >= openEnd) return []
        if (cEnd > openStart) openStart = cEnd
      } else if (!isStartDay && !isEndDay) {
        return [] // Middle of a multi-day closure
      }
    }
  }

  if (openStart >= openEnd) return []
  return [{ start: openStart, end: openEnd }]
}
