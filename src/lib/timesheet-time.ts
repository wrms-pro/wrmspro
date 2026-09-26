/**
 * Timesheet date arithmetic, in the workshop's time zone.
 *
 * A timesheet is a question about calendar days -- "what did Erik work on
 * Tuesday" -- and a calendar day only exists in a time zone. The browser's is
 * wrong (the owner checking payroll from holiday is not in the workshop), and
 * the server's is wrong (it is whatever region the container landed in). The
 * workshop's is the one stored under SETTING_KEYS.TIMEZONE, and every range
 * boundary, day grouping, grid cell and CSV date on the Timesheets page goes
 * through this module so that there is exactly one answer to "which day was
 * that".
 *
 * Days are passed around as `YYYY-MM-DD` keys rather than Date objects. A key
 * is a calendar date with no instant attached, which is what a day in a
 * timesheet is; turning it into an instant is a separate, explicit step that
 * names the zone.
 *
 * No I/O and no clock reads: `now` is always a parameter, so every rule here is
 * testable without a database or fake timers.
 */

export type DayKey = string

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/
const TIME_OF_DAY = /^([01]\d|2[0-3]):([0-5]\d)$/
const MINUTE = 60_000

/** How many days the page will query at once. A year is plenty for payroll. */
export const MAX_RANGE_DAYS = 366

/** Beyond this the day-by-day grid is unreadable; totals and entries still show. */
export const MAX_GRID_DAYS = 31

/** The reference day the grid shades against. */
export const REFERENCE_DAY_MINUTES = 8 * 60

// ---------------------------------------------------------------------------
// Time zones
// ---------------------------------------------------------------------------

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    formatters.set(timeZone, formatter)
  }
  return formatter
}

export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value) return false
  try {
    formatterFor(value)
    return true
  } catch {
    return false
  }
}

/**
 * The zone to calculate in. A workshop that has never set one is calculated in
 * UTC -- consistent and predictable, and the same fallback the reports use (see
 * section 3 of docs/operations/known-limits.md). The page says which zone it
 * used, so a wrong one is visible rather than silent.
 */
export function resolveTimeZone(value: unknown): string {
  return isValidTimeZone(value) ? value : 'UTC'
}

type WallClock = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

function wallClockAt(instant: number, timeZone: string): WallClock {
  const parts = formatterFor(timeZone).formatToParts(new Date(instant))
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0)
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    // Some engines still render midnight as 24 even with h23.
    hour: get('hour') % 24,
    minute: get('minute'),
    second: get('second'),
  }
}

/** Milliseconds the zone is ahead of UTC at a given instant. */
function offsetAt(instant: number, timeZone: string): number {
  const wall = wallClockAt(instant, timeZone)
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second)
  return asUtc - (instant - (((instant % 1000) + 1000) % 1000))
}

/**
 * The instant a wall-clock time happens in a zone.
 *
 * Two passes because the offset depends on the instant being solved for: the
 * first guess uses the offset at the wall time read as UTC, the second corrects
 * it if a daylight-saving change sits between the two. A wall time that does
 * not exist (the hour skipped when clocks go forward) resolves to the instant
 * just after the gap, which is what a person typing it meant.
 */
function wallClockToInstant(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): number {
  const wall = Date.UTC(year, month - 1, day, hour, minute)
  let instant = wall - offsetAt(wall, timeZone)
  const corrected = offsetAt(instant, timeZone)
  if (wall - corrected !== instant) instant = wall - corrected
  return instant
}

// ---------------------------------------------------------------------------
// Day keys
// ---------------------------------------------------------------------------

export function isDayKey(value: unknown): value is DayKey {
  if (typeof value !== 'string' || !DAY_KEY.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

export function isTimeOfDay(value: unknown): value is string {
  return typeof value === 'string' && TIME_OF_DAY.test(value)
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** The workshop-local calendar date an instant falls on. */
export function dayKeyInZone(date: Date, timeZone: string): DayKey {
  const wall = wallClockAt(date.getTime(), timeZone)
  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}`
}

/** The workshop-local `HH:mm` an instant shows on the wall. */
export function timeOfDayInZone(date: Date, timeZone: string): string {
  const wall = wallClockAt(date.getTime(), timeZone)
  return `${pad(wall.hour)}:${pad(wall.minute)}`
}

function keyParts(key: DayKey): [number, number, number] {
  const [y, m, d] = key.split('-').map(Number)
  return [y, m, d]
}

export function addDays(key: DayKey, days: number): DayKey {
  const [y, m, d] = keyParts(key)
  const date = new Date(Date.UTC(y, m - 1, d + days))
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

/** 0 = Sunday … 6 = Saturday, matching Date#getDay and the work board setting. */
export function weekdayOf(key: DayKey): number {
  const [y, m, d] = keyParts(key)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** Whole days from `from` to `to`; zero when they are the same day. */
export function daysBetween(from: DayKey, to: DayKey): number {
  const [fy, fm, fd] = keyParts(from)
  const [ty, tm, td] = keyParts(to)
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000)
}

/** Every day from `from` to `to`, inclusive. */
export function eachDay(from: DayKey, to: DayKey): DayKey[] {
  const count = daysBetween(from, to)
  const days: DayKey[] = []
  for (let i = 0; i <= count; i++) days.push(addDays(from, i))
  return days
}

/** The instant a workshop-local day begins. Not always 00:00 UTC-offset-adjusted: DST. */
export function startOfDayInZone(key: DayKey, timeZone: string): Date {
  const [y, m, d] = keyParts(key)
  return new Date(wallClockToInstant(y, m, d, 0, 0, timeZone))
}

/** The instant a workshop-local date and `HH:mm` names. */
export function zonedInstant(key: DayKey, time: string, timeZone: string): Date {
  const [y, m, d] = keyParts(key)
  const [hh, mm] = time.split(':').map(Number)
  return new Date(wallClockToInstant(y, m, d, hh, mm, timeZone))
}

// ---------------------------------------------------------------------------
// Ranges and presets
// ---------------------------------------------------------------------------

export const TIMESHEET_PRESETS = [
  'today',
  'yesterday',
  'this-week',
  'last-week',
  'this-month',
  'last-month',
] as const

export type TimesheetPreset = (typeof TIMESHEET_PRESETS)[number]

export type DayRange = { from: DayKey; to: DayKey }

export function isTimesheetPreset(value: unknown): value is TimesheetPreset {
  return typeof value === 'string' && (TIMESHEET_PRESETS as readonly string[]).includes(value)
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/**
 * The days a preset covers, as seen from the workshop at `now`.
 *
 * Weeks start on the work board's configured day, so "this week" here and on
 * the board are the same seven days. Ranges are inclusive of both ends.
 */
export function resolvePreset(
  preset: TimesheetPreset,
  now: Date,
  timeZone: string,
  weekStartDay = 1
): DayRange {
  const today = dayKeyInZone(now, timeZone)
  const start =
    Number.isInteger(weekStartDay) && weekStartDay >= 0 && weekStartDay <= 6 ? weekStartDay : 1

  switch (preset) {
    case 'today':
      return { from: today, to: today }
    case 'yesterday': {
      const day = addDays(today, -1)
      return { from: day, to: day }
    }
    case 'this-week':
    case 'last-week': {
      const back = (weekdayOf(today) - start + 7) % 7
      const weekStart = addDays(today, -back - (preset === 'last-week' ? 7 : 0))
      return { from: weekStart, to: addDays(weekStart, 6) }
    }
    case 'this-month':
    case 'last-month': {
      let [y, m] = keyParts(today)
      if (preset === 'last-month') {
        m -= 1
        if (m === 0) {
          m = 12
          y -= 1
        }
      }
      return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDayOfMonth(y, m))}` }
    }
  }
}

/** The half-open instant window `[start, end)` a day range covers in a zone. */
export function rangeBounds(range: DayRange, timeZone: string): { start: Date; end: Date } {
  return {
    start: startOfDayInZone(range.from, timeZone),
    end: startOfDayInZone(addDays(range.to, 1), timeZone),
  }
}

/**
 * Check a requested range is one the page will run. Returns the reason when it
 * is not, so the caller can say it rather than silently widen or narrow it.
 */
export function validateRange(range: { from: unknown; to: unknown }): string | null {
  if (!isDayKey(range.from) || !isDayKey(range.to)) return 'Pick a start and end date.'
  if (range.to < range.from) return 'The end date is before the start date.'
  if (daysBetween(range.from, range.to) + 1 > MAX_RANGE_DAYS) {
    return `Pick a range of ${MAX_RANGE_DAYS} days or fewer.`
  }
  return null
}

// ---------------------------------------------------------------------------
// Minutes
// ---------------------------------------------------------------------------

/**
 * Whole minutes in one stretch. Rounded to the nearest minute, never negative,
 * and the same rule as `workedMinutes` in labour-time so the job card, the
 * report and the timesheet agree about one entry.
 */
export function stretchMinutes(startedAt: Date, endedAt: Date): number {
  return Math.max(0, Math.round((endedAt.getTime() - startedAt.getTime()) / MINUTE))
}

/**
 * Split one stretch into minutes per workshop-local day.
 *
 * A night shift from 22:00 to 02:00 is one entry in the detail list, but two
 * hours of Monday and two of Tuesday in the grid -- otherwise Monday reads as a
 * four-hour day and Tuesday as nothing.
 *
 * The parts always sum to exactly `stretchMinutes(start, end)`. Rounding each
 * day separately would not: two halves of 30.5 minutes each round up and the
 * grid would show a minute nobody worked. So the split is done in
 * milliseconds and whole minutes are handed out by largest remainder.
 */
export function splitMinutesByDay(
  startedAt: Date,
  endedAt: Date,
  timeZone: string
): Array<{ day: DayKey; minutes: number }> {
  const start = startedAt.getTime()
  const end = endedAt.getTime()
  if (end <= start) return [{ day: dayKeyInZone(startedAt, timeZone), minutes: 0 }]

  const pieces: Array<{ day: DayKey; ms: number }> = []
  let cursor = start
  let day = dayKeyInZone(startedAt, timeZone)
  // A year of days is the most any real entry could cross; the guard only
  // stops a corrupt row from spinning.
  for (let i = 0; cursor < end && i <= MAX_RANGE_DAYS; i++) {
    const next = startOfDayInZone(addDays(day, 1), timeZone).getTime()
    const until = Math.min(end, next)
    pieces.push({ day, ms: until - cursor })
    cursor = until
    day = addDays(day, 1)
  }

  // The floors sum to at most the exact total, and the rounded total is at
  // least its floor, so the remainder is never negative and never more than
  // the number of pieces: one extra minute each, to the largest fractions.
  const total = stretchMinutes(startedAt, endedAt)
  const exact = pieces.map((piece) => piece.ms / MINUTE)
  const floors = exact.map(Math.floor)
  let remainder = total - floors.reduce((sum, n) => sum + n, 0)
  const order = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index)
  for (const { index } of order) {
    if (remainder <= 0) break
    floors[index] += 1
    remainder -= 1
  }

  return pieces.map((piece, index) => ({ day: piece.day, minutes: floors[index] }))
}

// ---------------------------------------------------------------------------
// The timesheet itself
// ---------------------------------------------------------------------------

export type TimesheetEntryInput = {
  id: string
  technicianId: string | null
  technicianName: string | null
  startedAt: Date
  endedAt: Date | null
}

/** Groups entries whose technician row has gone by the name they were recorded under. */
export function technicianKey(entry: {
  technicianId: string | null
  technicianName: string | null
}): string {
  return entry.technicianId ?? `name:${entry.technicianName ?? ''}`
}

export type TimesheetSummary = {
  /** Minutes per technician key, per day, within the range only. */
  cells: Map<string, Map<DayKey, number>>
  technicianTotals: Map<string, number>
  dayTotals: Map<DayKey, number>
  /** Everything in the range, with running clocks measured to `now`. */
  totalMinutes: number
  /** Technicians with at least one minute in the range. */
  techniciansWithTime: number
  /** Technicians with a clock running right now, within the filter. */
  onTheClock: number
  /** Technician-days with any time: the denominator of the average. */
  activeDays: number
  /** Minutes per active technician-day, or null when nobody worked. */
  averagePerActiveDay: number | null
  /** Each entry's start day and its full duration, for the detail list. */
  entryDays: Map<string, { day: DayKey; minutes: number }>
}

/**
 * Roll entries up into the grid, the four headline figures and the per-day
 * totals, from one pass and one `now`.
 *
 * Every number on the page comes out of here, which is what makes the grid,
 * the day subtotals and the headline total agree: they are sums of the same
 * per-day minutes rather than three separate calculations.
 *
 * Entries that began before the range but ran into it contribute only the
 * minutes inside it -- a payroll week must not include last Sunday night.
 *
 * "Average per active day" divides by technician-days that had time, not by
 * calendar days: a Saturday nobody worked is not an idle day, and two people
 * each working eight hours on Monday is an eight-hour average, not sixteen.
 */
export function summariseTimesheet(
  entries: TimesheetEntryInput[],
  range: DayRange,
  timeZone: string,
  now: Date
): TimesheetSummary {
  const cells = new Map<string, Map<DayKey, number>>()
  const technicianTotals = new Map<string, number>()
  const dayTotals = new Map<DayKey, number>()
  const entryDays = new Map<string, { day: DayKey; minutes: number }>()
  const running = new Set<string>()
  let totalMinutes = 0

  for (const entry of entries) {
    const end = entry.endedAt ?? now
    const key = technicianKey(entry)
    entryDays.set(entry.id, {
      day: dayKeyInZone(entry.startedAt, timeZone),
      minutes: stretchMinutes(entry.startedAt, end),
    })
    if (!entry.endedAt) running.add(key)

    for (const { day, minutes } of splitMinutesByDay(entry.startedAt, end, timeZone)) {
      if (day < range.from || day > range.to || minutes === 0) continue
      const row = cells.get(key) ?? new Map<DayKey, number>()
      row.set(day, (row.get(day) ?? 0) + minutes)
      cells.set(key, row)
      technicianTotals.set(key, (technicianTotals.get(key) ?? 0) + minutes)
      dayTotals.set(day, (dayTotals.get(day) ?? 0) + minutes)
      totalMinutes += minutes
    }
  }

  let activeDays = 0
  for (const row of cells.values()) activeDays += row.size

  return {
    cells,
    technicianTotals,
    dayTotals,
    totalMinutes,
    techniciansWithTime: technicianTotals.size,
    onTheClock: running.size,
    activeDays,
    averagePerActiveDay: activeDays > 0 ? Math.round(totalMinutes / activeDays) : null,
    entryDays,
  }
}

// ---------------------------------------------------------------------------
// Presentation
// ---------------------------------------------------------------------------

/** `7h 05m`, `45m`, `0m`. Hours are never dropped once there is one. */
export function formatMinutes(total: number): string {
  const safe = Math.max(0, Math.round(total))
  const hours = Math.floor(safe / 60)
  const minutes = safe % 60
  return hours === 0 ? `${minutes}m` : `${hours}h ${pad(minutes)}m`
}

/** Payroll hours: minutes as decimal hours to two places. */
export function decimalHours(total: number): string {
  return (Math.max(0, total) / 60).toFixed(2)
}
