import type { ClosedPeriod } from './calendar'

/**
 * Lightweight RFC 5545 iCalendar (.ics) parser for holiday calendar subscriptions.
 * Extracts events (VEVENT) covering workshop closed days.
 */

function unfold(text: string): string[] {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n')
}

function parseDateValue(value: string): string | null {
  // Matches YYYYMMDD or YYYYMMDDTHHMMSSZ
  const match = value.match(/^(\d{4})(\d{2})(\d{2})/)
  if (!match) return null
  return `${match[1]}-${match[2]}-${match[3]}`
}

export function parseIcsCalendar(
  icsText: string,
  nameFallback = 'External Calendar'
): ClosedPeriod[] {
  const lines = unfold(icsText)
  const closures: ClosedPeriod[] = []

  let inEvent = false
  let summary = ''
  let startDate = ''
  let endDate = ''

  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed === 'BEGIN:VEVENT') {
      inEvent = true
      summary = ''
      startDate = ''
      endDate = ''
      continue
    }

    if (trimmed === 'END:VEVENT') {
      if (inEvent && startDate) {
        closures.push({
          name: summary || nameFallback,
          source: 'feed',
          startDate,
          endDate: endDate || startDate,
        })
      }
      inEvent = false
      continue
    }

    if (!inEvent) continue

    const colonIndex = trimmed.indexOf(':')
    if (colonIndex === -1) continue

    const prop = trimmed.slice(0, colonIndex).toUpperCase()
    const val = trimmed.slice(colonIndex + 1)

    if (prop.startsWith('SUMMARY')) {
      summary = val
    } else if (prop.startsWith('DTSTART')) {
      const parsed = parseDateValue(val)
      if (parsed) startDate = parsed
    } else if (prop.startsWith('DTEND')) {
      const parsed = parseDateValue(val)
      if (parsed) endDate = parsed
    }
  }

  return closures
}
