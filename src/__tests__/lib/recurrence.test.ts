/**
 * When a recurring thing next runs.
 *
 * Five copies of this existed and every one advanced months with
 * `setMonth(getMonth() + n)`, which overflows. Two of them also disagreed with
 * the other three about what a quarter is.
 */
import { afterAll, describe, expect, it } from 'vitest'
import { addDays, nextRunAfter, repeats } from '@/lib/recurrence'

/** Local dates, because the callers store and compare local dates. */
const on = (iso: string) => new Date(`${iso}T09:00:00`)
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

describe('nextRunAfter', () => {
  describe('the month a monthly schedule used to skip', () => {
    // setMonth on 31 January asks for 31 February, which rolls into March. A
    // monthly invoice starting on the 31st was never raised in February at
    // all: eleven in the first year instead of twelve.
    it.each([
      ['2026-01-31', '2026-02-28'],
      ['2026-01-30', '2026-02-28'],
      ['2026-01-29', '2026-02-28'],
      ['2026-03-31', '2026-04-30'],
      ['2026-05-31', '2026-06-30'],
    ])('%s + 1 month is %s, not a date in the month after', (from, expected) => {
      expect(day(nextRunAfter(on(from), 'monthly'))).toBe(expected)
    })

    it('lands in February of a leap year on the 29th', () => {
      expect(day(nextRunAfter(on('2028-01-31'), 'monthly'))).toBe('2028-02-29')
    })

    it('keeps the day when the target month is long enough', () => {
      expect(day(nextRunAfter(on('2026-01-15'), 'monthly'))).toBe('2026-02-15')
      expect(day(nextRunAfter(on('2026-01-31'), 'monthly'))).not.toBe('2026-03-03')
    })
  })

  describe('a quarter is three months', () => {
    // The two report-schedule copies advanced four, so a workshop asking for a
    // quarterly report got one every four months -- three a year, not four.
    it('advances three months', () => {
      expect(day(nextRunAfter(on('2026-01-15'), 'quarterly'))).toBe('2026-04-15')
    })

    it('gives four in a year', () => {
      let d = on('2026-01-15')
      const dates: string[] = []
      for (let i = 0; i < 4; i++) {
        d = nextRunAfter(d, 'quarterly')
        dates.push(day(d))
      }
      expect(dates).toEqual(['2026-04-15', '2026-07-15', '2026-10-15', '2027-01-15'])
    })

    it('clamps like every other month step', () => {
      expect(day(nextRunAfter(on('2026-08-31'), 'quarterly'))).toBe('2026-11-30')
    })
  })

  describe('the other frequencies', () => {
    it.each([
      ['daily', '2026-01-31', '2026-02-01'],
      ['weekly', '2026-01-31', '2026-02-07'],
      ['biweekly', '2026-01-31', '2026-02-14'],
      ['bimonthly', '2026-01-31', '2026-03-31'],
      ['semiannually', '2026-01-31', '2026-07-31'],
      ['yearly', '2026-01-31', '2027-01-31'],
    ])('%s from %s reaches %s', (frequency, from, expected) => {
      expect(day(nextRunAfter(on(from), frequency))).toBe(expected)
    })

    it('clamps a yearly step out of a leap day', () => {
      expect(day(nextRunAfter(on('2028-02-29'), 'yearly'))).toBe('2029-02-28')
    })
  })

  it('leaves an unrecognised frequency where it was', () => {
    // What all five originals did -- their switch had no default. A schedule
    // with a bad frequency stops advancing rather than firing repeatedly.
    expect(day(nextRunAfter(on('2026-01-15'), 'fortnightly'))).toBe('2026-01-15')
  })

  it('keeps the time of day', () => {
    const next = nextRunAfter(new Date('2026-01-31T14:30:00'), 'monthly')
    expect(next.getHours()).toBe(14)
    expect(next.getMinutes()).toBe(30)
  })

  it('does not mutate what it was given', () => {
    const from = on('2026-01-31')
    nextRunAfter(from, 'monthly')
    expect(day(from)).toBe('2026-01-31')
  })
})

describe('repeats', () => {
  it.each(['daily', 'weekly', 'biweekly', 'monthly', 'bimonthly', 'quarterly', 'semiannually', 'yearly'])(
    '%s does',
    (frequency) => {
      expect(repeats(frequency)).toBe(true)
    }
  )

  it.each(['once', '', 'fortnightly'])('%s does not', (frequency) => {
    expect(repeats(frequency)).toBe(false)
  })
})

describe('addDays', () => {
  /**
   * Six places computed an invoice due date as
   * `getTime() + days * 86400000`. A day is not always 86,400,000
   * milliseconds: where clocks go back in autumn one of them is 25 hours.
   */
  const OSLO = 'Europe/Oslo'
  const original = process.env.TZ

  afterAll(() => {
    process.env.TZ = original
  })

  it('crosses a clocks-go-back weekend without losing a day', () => {
    process.env.TZ = OSLO
    // 18 October 2026 + 14 days spans the last Sunday in October. Adding
    // milliseconds lands at 23:00 on the 31st; the due date printed on the
    // invoice was a day early.
    const invoiceDate = new Date(2026, 9, 18)
    const inNovember = new Date(2026, 10, 1)

    // Guard the test itself. Setting TZ mid-run works on this Node, but if it
    // ever stops the offsets match, the assertion below holds trivially, and
    // this would claim to cover DST while covering nothing.
    expect(
      invoiceDate.getTimezoneOffset(),
      'the clocks do not change in the test timezone, so this proves nothing'
    ).not.toBe(inNovember.getTimezoneOffset())

    const byMilliseconds = new Date(invoiceDate.getTime() + 14 * 86_400_000)
    const result = addDays(invoiceDate, 14)

    expect(byMilliseconds.getDate(), 'the old arithmetic lands a day early').toBe(31)
    expect(result.getDate(), 'should be the 1st of November').toBe(1)
    expect(result.getMonth()).toBe(10)
  })

  it('keeps the time of day', () => {
    const from = new Date(2026, 0, 15, 14, 30)
    const next = addDays(from, 30)
    expect([next.getHours(), next.getMinutes()]).toEqual([14, 30])
  })

  it('accepts a date string, as the invoice paths pass', () => {
    expect(addDays('2026-01-15T00:00:00', 14).getDate()).toBe(29)
  })

  it('walks into the next month and year', () => {
    expect(addDays(new Date(2026, 11, 20), 20).getFullYear()).toBe(2027)
    expect(addDays(new Date(2026, 11, 20), 20).getDate()).toBe(9)
  })

  it('does not mutate what it was given', () => {
    const from = new Date(2026, 0, 15)
    addDays(from, 30)
    expect(from.getDate()).toBe(15)
  })
})
