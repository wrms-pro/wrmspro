/**
 * A report covers the period its label names.
 *
 * `last30d` was `setMonth(getMonth() - 1)`. A month is not thirty days, and
 * `setMonth` overflows: on 31 May it asks for 31 April and rolls to 1 May.
 * Measured across the month-ends of one year the window came out at 29, 31 or
 * 32 days and never 30 -- so a "last 30 days" revenue report could show 32 days
 * of trading, which somebody reads as a month.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getDateRange } from '@/lib/cron/report-schedules'

afterEach(() => {
  vi.useRealTimers()
})

/** Inclusive calendar days in the window, as of a given day. */
function windowDays(range: string, on: Date): number {
  vi.useFakeTimers()
  vi.setSystemTime(on)
  const { start, end } = getDateRange(range)
  return Math.round((end.getTime() - start.getTime()) / 86_400_000)
}

/** Every month-end in a year — where the old arithmetic went wrong. */
function monthEnds(year: number): Date[] {
  const days: Date[] = []
  for (let month = 0; month < 12; month++) {
    for (let day = 26; day <= 31; day++) {
      const d = new Date(year, month, day, 12)
      if (d.getMonth() === month) days.push(d)
    }
  }
  return days
}

describe('a report window', () => {
  it.each([
    ['last1d', 1],
    ['last7d', 7],
    ['last14d', 14],
    ['last30d', 30],
    ['last60d', 60],
    ['last90d', 90],
  ])('%s is %d days, on every month-end in a year', (range, expected) => {
    for (const on of monthEnds(2026)) {
      expect(windowDays(range, on), `${range} on ${on.toDateString()}`).toBe(expected)
    }
  })

  it('a month range still follows the calendar', () => {
    // last6m is labelled in months, so it varies with month length. That is
    // the point of keeping the two kinds apart.
    const days = windowDays('last6m', new Date(2026, 4, 31, 12))
    expect(days).toBeGreaterThan(180)
    expect(days).toBeLessThan(185)
  })

  it('a month range does not overflow off a 31st', () => {
    // 31 May minus six months is 30 November, not 1 December.
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 4, 31, 12))

    const { start } = getDateRange('last6m')

    expect(start.getMonth(), 'November is month 10').toBe(10)
    expect(start.getDate()).toBe(30)
  })

  it('year to date starts on 1 January', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 6, 15, 12))

    const { start } = getDateRange('ytd')

    expect(start.getMonth()).toBe(0)
    expect(start.getDate()).toBe(1)
    expect(start.getFullYear()).toBe(2026)
  })

  it('an unrecognised range falls back to the previous month, without overflowing', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 4, 31, 12))

    const { start } = getDateRange('lastFortnight')

    expect(start.getMonth(), 'April is month 3').toBe(3)
    expect(start.getDate()).toBe(30)
  })

  it('starts at the beginning of its first day and ends at the close of its last', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 4, 15, 12))

    const { start, end } = getDateRange('last7d')

    expect([start.getHours(), start.getMinutes(), start.getSeconds()]).toEqual([0, 0, 0])
    expect([end.getHours(), end.getMinutes(), end.getSeconds()]).toEqual([23, 59, 59])
  })
})
