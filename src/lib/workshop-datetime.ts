/* Ported & adapted for WRMS Pro from TorqVoice (Elastic License 2.0) */

import { addZonedDays, startOfZonedDay, zonedDate } from '@/lib/timezone'

/**
 * Parses a workshop-local date or datetime string (`YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`)
 * in the workshop's configured timezone rather than server UTC.
 */
export function parseWorkshopDateTime(value: string, timeZone: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(value.trim())
  const date = m
    ? zonedDate(
        Number(m[1]),
        Number(m[2]),
        Number(m[3]),
        m[4] ? Number(m[4]) : 0,
        m[5] ? Number(m[5]) : 0,
        timeZone
      )
    : new Date(value)
  if (Number.isNaN(date.getTime())) throw new Error('Invalid date/time')
  return date
}

/**
 * Returns undefined for empty or malformed date input.
 */
export function toSafeWorkshopDate(
  value: string | null | undefined,
  timeZone: string
): Date | undefined {
  if (!value) return undefined
  try {
    const date = parseWorkshopDateTime(value, timeZone)
    const year = date.getUTCFullYear()
    return year >= 1900 && year <= 2100 ? date : undefined
  } catch {
    return undefined
  }
}

/**
 * Last instant (23:59:59.999 in `timeZone`) of the named calendar day.
 */
export function endOfWorkshopDay(
  value: string | null | undefined,
  timeZone: string
): Date | undefined {
  const start = toSafeWorkshopDate(value, timeZone)
  if (!start) return undefined
  return new Date(addZonedDays(startOfZonedDay(start, timeZone), 1, timeZone).getTime() - 1)
}
