/**
 * Date and time localization helpers for workshop calendar components.
 */

export function weekdayName(weekday: number, locale = 'en'): string {
  // 22 Nov 2026 was Sunday (weekday 0)
  const d = new Date(Date.UTC(2026, 10, 22 + weekday))
  return new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(d)
}

export function formatDateRange(
  startDate: string,
  endDate: string,
  startTime?: string | null,
  endTime?: string | null,
  locale = 'en-AU'
): string {
  if (startDate === endDate) {
    const d = new Date(`${startDate}T00:00:00.000Z`)
    const dateStr = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(d)

    if (startTime && endTime) return `${dateStr} (${startTime} – ${endTime})`
    if (startTime) return `${dateStr} (from ${startTime})`
    if (endTime) return `${dateStr} (until ${endTime})`
    return dateStr
  }

  const s = new Date(`${startDate}T00:00:00.000Z`)
  const e = new Date(`${endDate}T00:00:00.000Z`)
  const sStr = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(s)
  const eStr = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(e)

  return `${sStr} – ${eStr}`
}
