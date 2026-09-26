import type { DayKey } from '@/lib/timesheet-time'

/**
 * Print a workshop day key (`2026-09-25`) in the reader's language.
 *
 * A day key is a calendar date, not an instant, so it is formatted at noon UTC
 * *in* UTC: no zone can move it onto a neighbouring date, which is what
 * `new Date('2026-09-25')` in a browser west of Greenwich would do.
 */
export function formatDayKey(
  key: DayKey,
  locale: string,
  options: Intl.DateTimeFormatOptions
): string {
  const [y, m, d] = key.split('-').map(Number)
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(
      new Date(Date.UTC(y, m - 1, d, 12))
    )
  } catch {
    return key
  }
}
