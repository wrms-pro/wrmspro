/**
 * Wall-clock arithmetic in a named timezone using built-in Intl APIs.
 *
 * Provides timezone-aware conversions between instants (UTC) and wall-clock time
 * in the workshop's local timezone (e.g. 'Australia/Sydney', 'Australia/Melbourne',
 * 'Australia/Brisbane', 'Australia/Perth', 'Australia/Adelaide', 'Australia/Darwin').
 * Guarantees consistent date/time parsing and rendering regardless of server timezone.
 */

export interface ZonedParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  /** 0 = Sunday, as Date#getDay */
  weekday: number
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const formatters = new Map<string, Intl.DateTimeFormat>()

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
    })
    formatters.set(timeZone, f)
  }
  return f
}

/** Returns the wall-clock components in `timeZone` for a given `date`. */
export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts: Record<string, string> = {}
  for (const p of getFormatter(timeZone).formatToParts(date)) {
    parts[p.type] = p.value
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    weekday: WEEKDAYS.indexOf(parts.weekday),
  }
}

/** Offset of `timeZone` from UTC at `date`, in minutes. */
export function zoneOffsetMinutes(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0, 0)
  const truncated = Math.floor(date.getTime() / 60_000) * 60_000
  return Math.round((asUtc - truncated) / 60_000)
}

/**
 * Creates a Date representing the instant when the wall clock in `timeZone`
 * reads the specified year, month, day, hour, minute. Settles across DST transitions.
 */
export function zonedDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0, 0)
  let offset = zoneOffsetMinutes(new Date(guess), timeZone)
  let result = guess - offset * 60_000
  const check = zoneOffsetMinutes(new Date(result), timeZone)
  if (check !== offset) {
    offset = check
    result = guess - offset * 60_000
  }
  return new Date(result)
}

/** Midnight at the start of the day `date` falls on in `timeZone`. */
export function startOfZonedDay(date: Date, timeZone: string): Date {
  const p = zonedParts(date, timeZone)
  return zonedDate(p.year, p.month, p.day, 0, 0, timeZone)
}

/** The same wall-clock day, `days` later in `timeZone`. */
export function addZonedDays(date: Date, days: number, timeZone: string): Date {
  const p = zonedParts(date, timeZone)
  return zonedDate(p.year, p.month, p.day + days, 0, 0, timeZone)
}

/**
 * The same wall-clock day `months` later in `timeZone`.
 * Clamps days to end-of-month (e.g. 31 Jan + 1 month = 28/29 Feb).
 */
export function addZonedMonths(date: Date, months: number, timeZone: string): Date {
  const p = zonedParts(date, timeZone)
  let targetYear = p.year
  let targetMonth = p.month + months
  while (targetMonth > 12) {
    targetYear++
    targetMonth -= 12
  }
  while (targetMonth < 1) {
    targetYear--
    targetMonth += 12
  }
  const daysInMonth = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate()
  const targetDay = Math.min(p.day, daysInMonth)
  return zonedDate(targetYear, targetMonth, targetDay, p.hour, p.minute, timeZone)
}

/** Instant for "HH:mm" on the day `date` falls on in `timeZone`. */
export function atZonedTime(date: Date, hhmm: string, timeZone: string): Date {
  const [h, m] = hhmm.split(':').map(Number)
  const p = zonedParts(date, timeZone)
  return zonedDate(
    p.year,
    p.month,
    p.day,
    Number.isFinite(h) ? h : 0,
    Number.isFinite(m) ? m : 0,
    timeZone
  )
}

/** Returns YYYY-MM-DD key of the day `date` falls on in `timeZone`. */
export function zonedDayKey(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}

export function isZonedWeekend(date: Date, timeZone: string): boolean {
  const w = zonedParts(date, timeZone).weekday
  return w === 0 || w === 6
}

/** Validates and returns a safe IANA time zone, defaulting to Australia/Sydney. */
export function safeTimeZone(
  value: string | null | undefined,
  fallback = 'Australia/Sydney'
): string {
  if (!value) return fallback
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return value
  } catch {
    return fallback
  }
}

export function resolveWorkshopTimeZone(
  explicit: string | null | undefined,
  detected: string | null | undefined
): string {
  return safeTimeZone(explicit?.trim() || detected?.trim() || null)
}

/** Returns YYYY-MM-DD input string for a date in `timeZone`. */
export function zonedDateInput(date: Date, timeZone: string): string {
  if (!timeZone) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  }
  const p = zonedParts(date, timeZone)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`
}

/** Returns HH:mm input string for a date in `timeZone`. */
export function zonedTimeInput(date: Date, timeZone: string): string {
  if (!timeZone) return `${pad(date.getHours())}:${pad(date.getMinutes())}`
  const p = zonedParts(date, timeZone)
  return `${pad(p.hour)}:${pad(p.minute)}`
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}
