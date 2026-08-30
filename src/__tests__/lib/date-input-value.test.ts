/**
 * A date field shows the day the person filling it in is living through.
 *
 * Sixteen call sites built their value with `toISOString().split('T')[0]`,
 * which is the UTC calendar date. That is not the local one for most of the
 * world for part of every day: east of UTC it reads as yesterday through the
 * morning, west of it as tomorrow through the evening. The payment date field
 * defaulted that way, so a payment taken on Friday evening in Los Angeles was
 * dated Saturday.
 *
 * These tests pin the boundary rather than the middle of the day, because the
 * middle of the day is where the bug hides.
 */
import { describe, expect, it } from 'vitest'
import { toDateInputValue } from '@/lib/format'

describe('toDateInputValue', () => {
  it('gives the local calendar date, not the UTC one', () => {
    // Local midnight on the 30th. In any timezone ahead of UTC this instant is
    // still the 29th in UTC, which is what the old expression returned.
    const localMidnight = new Date(2026, 7, 30, 0, 0, 0)

    expect(toDateInputValue(localMidnight)).toBe('2026-08-30')
  })

  it('still says today late in the evening', () => {
    // The other end: west of UTC this instant is already tomorrow in UTC.
    const lateEvening = new Date(2026, 7, 30, 23, 59, 0)

    expect(toDateInputValue(lateEvening)).toBe('2026-08-30')
  })

  it('pads single-digit months and days', () => {
    expect(toDateInputValue(new Date(2026, 0, 5))).toBe('2026-01-05')
  })

  it('agrees with the date the reader would read off a calendar', () => {
    const d = new Date(2026, 7, 30, 14, 30)
    const [y, m, day] = toDateInputValue(d).split('-').map(Number)

    expect([y, m, day]).toEqual([d.getFullYear(), d.getMonth() + 1, d.getDate()])
  })

  it('accepts a string', () => {
    expect(toDateInputValue('2026-08-30T12:00:00')).toBe('2026-08-30')
  })

  it('returns empty rather than "NaN-NaN-NaN" for an unusable value', () => {
    // These feed straight into a value attribute; a date input silently
    // ignores a malformed one, so the field would go blank with no clue why.
    expect(toDateInputValue('not a date')).toBe('')
  })

  it('defaults to now', () => {
    const now = new Date()

    expect(toDateInputValue()).toBe(
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')}`
    )
  })

  it('round-trips through a date input back to the same local day', () => {
    const original = new Date(2026, 7, 30, 22, 15)
    const [y, m, d] = toDateInputValue(original).split('-').map(Number)

    expect(new Date(y, m - 1, d).getDate()).toBe(original.getDate())
  })
})
