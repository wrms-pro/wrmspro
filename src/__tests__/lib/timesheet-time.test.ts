/**
 * Timesheet day arithmetic, in the workshop's time zone.
 *
 * The properties worth holding:
 *
 *  - a day is the workshop's day, not UTC's and not the browser's: the same
 *    instant is Friday in Auckland and Thursday in Los Angeles;
 *  - every preset covers the days a person means by its name, with weeks
 *    starting where the work board says they do;
 *  - a stretch over midnight is split by calendar day, and the parts add up to
 *    exactly the whole -- no minute appears or disappears in the split;
 *  - daylight-saving days are 23 or 25 hours long, not 24;
 *  - the headline figures are sums of the same per-day minutes as the grid.
 *
 * Instants are written in UTC throughout, with the local time beside them, so
 * each expectation can be checked by hand.
 */
import { describe, expect, it } from 'vitest'
import {
  addDays,
  dayKeyInZone,
  decimalHours,
  eachDay,
  formatMinutes,
  isDayKey,
  rangeBounds,
  resolvePreset,
  resolveTimeZone,
  splitMinutesByDay,
  startOfDayInZone,
  summariseTimesheet,
  timeOfDayInZone,
  validateRange,
  weekdayOf,
  zonedInstant,
} from '@/lib/timesheet-time'

const AKL = 'Pacific/Auckland'
const LAX = 'America/Los_Angeles'
const SYD = 'Australia/Sydney'

// Friday 25 September 2026, 02:00 UTC: 14:00 Friday in Auckland (NZST, +12),
// 19:00 Thursday in Los Angeles (PDT, -7).
const NOW = new Date('2026-09-25T02:00:00Z')

describe('day keys', () => {
  it('reads the calendar date in the workshop zone, not UTC', () => {
    expect(dayKeyInZone(NOW, AKL)).toBe('2026-09-25')
    expect(dayKeyInZone(NOW, LAX)).toBe('2026-09-24')
    expect(dayKeyInZone(NOW, 'UTC')).toBe('2026-09-25')
  })

  it('reads the wall-clock time in the workshop zone', () => {
    expect(timeOfDayInZone(NOW, AKL)).toBe('14:00')
    expect(timeOfDayInZone(NOW, LAX)).toBe('19:00')
  })

  it('does day arithmetic across month and year ends', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(eachDay('2026-09-29', '2026-10-02')).toEqual([
      '2026-09-29',
      '2026-09-30',
      '2026-10-01',
      '2026-10-02',
    ])
    expect(weekdayOf('2026-09-25')).toBe(5)
  })

  it('rejects dates that do not exist', () => {
    expect(isDayKey('2026-02-30')).toBe(false)
    expect(isDayKey('2026-13-01')).toBe(false)
    expect(isDayKey('26-09-25')).toBe(false)
    expect(isDayKey('2028-02-29')).toBe(true)
  })

  it('falls back to UTC for a missing or unknown zone rather than the server zone', () => {
    expect(resolveTimeZone('')).toBe('UTC')
    expect(resolveTimeZone(undefined)).toBe('UTC')
    expect(resolveTimeZone('Mars/Olympus_Mons')).toBe('UTC')
    expect(resolveTimeZone(AKL)).toBe(AKL)
  })
})

describe('turning typed times into instants', () => {
  it('reads a local date and time in the workshop zone', () => {
    expect(zonedInstant('2026-09-25', '07:30', AKL).toISOString()).toBe('2026-09-24T19:30:00.000Z')
    expect(zonedInstant('2026-09-25', '07:30', LAX).toISOString()).toBe('2026-09-25T14:30:00.000Z')
  })

  it('finds midnight on both sides of a daylight-saving change', () => {
    // Sydney moves to AEDT at 02:00 on Sunday 4 October 2026.
    expect(startOfDayInZone('2026-10-04', SYD).toISOString()).toBe('2026-10-03T14:00:00.000Z')
    expect(startOfDayInZone('2026-10-05', SYD).toISOString()).toBe('2026-10-04T13:00:00.000Z')
  })
})

describe('presets', () => {
  it('today and yesterday are the workshop’s', () => {
    expect(resolvePreset('today', NOW, AKL)).toEqual({ from: '2026-09-25', to: '2026-09-25' })
    expect(resolvePreset('yesterday', NOW, AKL)).toEqual({ from: '2026-09-24', to: '2026-09-24' })
    expect(resolvePreset('today', NOW, LAX)).toEqual({ from: '2026-09-24', to: '2026-09-24' })
    expect(resolvePreset('yesterday', NOW, LAX)).toEqual({ from: '2026-09-23', to: '2026-09-23' })
  })

  it('this week and last week start on the work board’s day', () => {
    expect(resolvePreset('this-week', NOW, AKL, 1)).toEqual({
      from: '2026-09-21',
      to: '2026-09-27',
    })
    expect(resolvePreset('last-week', NOW, AKL, 1)).toEqual({
      from: '2026-09-14',
      to: '2026-09-20',
    })
    expect(resolvePreset('this-week', NOW, AKL, 0)).toEqual({
      from: '2026-09-20',
      to: '2026-09-26',
    })
    // A Saturday start, seen on a Friday: the week began six days ago.
    expect(resolvePreset('this-week', NOW, AKL, 6)).toEqual({
      from: '2026-09-19',
      to: '2026-09-25',
    })
  })

  it('a week that starts today begins today', () => {
    const monday = new Date('2026-09-21T00:30:00Z') // 12:30 Monday in Auckland
    expect(resolvePreset('this-week', monday, AKL, 1)).toEqual({
      from: '2026-09-21',
      to: '2026-09-27',
    })
  })

  it('this month and last month cover whole months, across the year end', () => {
    expect(resolvePreset('this-month', NOW, AKL)).toEqual({ from: '2026-09-01', to: '2026-09-30' })
    expect(resolvePreset('last-month', NOW, AKL)).toEqual({ from: '2026-08-01', to: '2026-08-31' })
    const january = new Date('2026-01-10T00:00:00Z')
    expect(resolvePreset('last-month', january, 'UTC')).toEqual({
      from: '2025-12-01',
      to: '2025-12-31',
    })
    const march = new Date('2028-03-05T00:00:00Z')
    expect(resolvePreset('last-month', march, 'UTC')).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    })
  })

  it('an invalid week start falls back to Monday', () => {
    expect(resolvePreset('this-week', NOW, AKL, 9)).toEqual({
      from: '2026-09-21',
      to: '2026-09-27',
    })
  })
})

describe('custom ranges', () => {
  it('accepts a valid range and says why it refuses the rest', () => {
    expect(validateRange({ from: '2026-09-01', to: '2026-09-30' })).toBeNull()
    expect(validateRange({ from: '2026-09-25', to: '2026-09-25' })).toBeNull()
    expect(validateRange({ from: '2026-09-30', to: '2026-09-01' })).toMatch(/before the start/)
    expect(validateRange({ from: '2025-01-01', to: '2026-09-01' })).toMatch(/366 days or fewer/)
    expect(validateRange({ from: 'yesterday', to: '2026-09-01' })).toMatch(/start and end/)
  })

  it('bounds a range by the workshop’s midnights, including a DST week', () => {
    // NZ moves to NZDT (+13) at 02:00 on Sunday 27 September 2026, so this
    // Monday-to-Sunday week is 167 hours long.
    const { start, end } = rangeBounds({ from: '2026-09-21', to: '2026-09-27' }, AKL)
    expect(start.toISOString()).toBe('2026-09-20T12:00:00.000Z')
    expect(end.toISOString()).toBe('2026-09-27T11:00:00.000Z')
    expect((end.getTime() - start.getTime()) / 3_600_000).toBe(167)
  })
})

describe('splitting a stretch by day', () => {
  it('keeps a stretch inside one day whole', () => {
    // 08:00–16:30 Auckland on 22 September.
    expect(
      splitMinutesByDay(new Date('2026-09-21T20:00:00Z'), new Date('2026-09-22T04:30:00Z'), AKL)
    ).toEqual([{ day: '2026-09-22', minutes: 510 }])
  })

  it('splits a night shift across the workshop’s midnight', () => {
    // 22:00 Monday to 02:00 Tuesday, Auckland.
    expect(
      splitMinutesByDay(new Date('2026-09-21T10:00:00Z'), new Date('2026-09-21T14:00:00Z'), AKL)
    ).toEqual([
      { day: '2026-09-21', minutes: 120 },
      { day: '2026-09-22', minutes: 120 },
    ])
  })

  it('splits at the workshop’s midnight, not UTC’s', () => {
    // The same instants are 15:00–19:00 Monday in Los Angeles: one day.
    expect(
      splitMinutesByDay(new Date('2026-09-21T22:00:00Z'), new Date('2026-09-22T02:00:00Z'), LAX)
    ).toEqual([{ day: '2026-09-21', minutes: 240 }])
  })

  it('never invents or loses a minute when the halves round', () => {
    // 23:29:30 to 00:30:30 UTC: 30.5 minutes each side, 61 in all.
    const parts = splitMinutesByDay(
      new Date('2026-09-21T23:29:30Z'),
      new Date('2026-09-22T00:30:30Z'),
      'UTC'
    )
    expect(parts.reduce((sum, p) => sum + p.minutes, 0)).toBe(61)
    expect(parts.map((p) => p.day)).toEqual(['2026-09-21', '2026-09-22'])
  })

  it('counts a 23-hour daylight-saving day as 23 hours', () => {
    const parts = splitMinutesByDay(
      startOfDayInZone('2026-10-04', SYD),
      startOfDayInZone('2026-10-05', SYD),
      SYD
    )
    expect(parts).toEqual([{ day: '2026-10-04', minutes: 23 * 60 }])
  })

  it('spans several days for a clock left running', () => {
    const parts = splitMinutesByDay(
      new Date('2026-09-21T12:00:00Z'),
      new Date('2026-09-23T12:00:00Z'),
      'UTC'
    )
    expect(parts).toEqual([
      { day: '2026-09-21', minutes: 720 },
      { day: '2026-09-22', minutes: 1440 },
      { day: '2026-09-23', minutes: 720 },
    ])
  })
})

describe('summariseTimesheet', () => {
  const week = { from: '2026-09-21', to: '2026-09-27' }
  const at = (iso: string) => new Date(iso)
  // UTC throughout, so the days are the dates written.
  const entries = [
    // A: 8h Monday, 4h Tuesday.
    {
      id: 'a1',
      technicianId: 'A',
      technicianName: 'Aroha',
      startedAt: at('2026-09-21T08:00:00Z'),
      endedAt: at('2026-09-21T16:00:00Z'),
    },
    {
      id: 'a2',
      technicianId: 'A',
      technicianName: 'Aroha',
      startedAt: at('2026-09-22T08:00:00Z'),
      endedAt: at('2026-09-22T12:00:00Z'),
    },
    // B: 2h Monday, and a clock running since 10:00 Tuesday.
    {
      id: 'b1',
      technicianId: 'B',
      technicianName: 'Ben',
      startedAt: at('2026-09-21T09:00:00Z'),
      endedAt: at('2026-09-21T11:00:00Z'),
    },
    {
      id: 'b2',
      technicianId: 'B',
      technicianName: 'Ben',
      startedAt: at('2026-09-22T10:00:00Z'),
      endedAt: null,
    },
  ]
  const now = at('2026-09-22T12:00:00Z')

  it('computes the four headline figures', () => {
    const summary = summariseTimesheet(entries, week, 'UTC', now)
    expect(summary.totalMinutes).toBe(480 + 240 + 120 + 120)
    expect(summary.techniciansWithTime).toBe(2)
    expect(summary.onTheClock).toBe(1)
    // Four technician-days with time: A Mon, A Tue, B Mon, B Tue.
    expect(summary.activeDays).toBe(4)
    expect(summary.averagePerActiveDay).toBe(240)
  })

  it('makes the grid, the day totals and the headline total the same sum', () => {
    const summary = summariseTimesheet(entries, week, 'UTC', now)
    const cells = [...summary.cells.values()].flatMap((row) => [...row.values()])
    const days = [...summary.dayTotals.values()]
    const technicians = [...summary.technicianTotals.values()]
    const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
    expect(sum(cells)).toBe(summary.totalMinutes)
    expect(sum(days)).toBe(summary.totalMinutes)
    expect(sum(technicians)).toBe(summary.totalMinutes)
    expect(summary.dayTotals.get('2026-09-21')).toBe(600)
    expect(summary.cells.get('A')?.get('2026-09-22')).toBe(240)
  })

  it('counts only the minutes inside the range for a stretch that began before it', () => {
    // 22:00 Sunday to 02:00 Monday: only Monday's two hours belong to this week.
    const summary = summariseTimesheet(
      [
        {
          id: 'x',
          technicianId: 'A',
          technicianName: 'Aroha',
          startedAt: at('2026-09-20T22:00:00Z'),
          endedAt: at('2026-09-21T02:00:00Z'),
        },
      ],
      week,
      'UTC',
      now
    )
    expect(summary.totalMinutes).toBe(120)
    expect(summary.entryDays.get('x')).toEqual({ day: '2026-09-20', minutes: 240 })
  })

  it('has no average when nobody worked, rather than a zero', () => {
    const summary = summariseTimesheet([], week, 'UTC', now)
    expect(summary.totalMinutes).toBe(0)
    expect(summary.averagePerActiveDay).toBeNull()
  })

  it('keeps entries whose technician row is gone, keyed by name', () => {
    const summary = summariseTimesheet(
      [
        {
          id: 'g',
          technicianId: null,
          technicianName: 'Former Fred',
          startedAt: at('2026-09-21T08:00:00Z'),
          endedAt: at('2026-09-21T09:00:00Z'),
        },
      ],
      week,
      'UTC',
      now
    )
    expect(summary.technicianTotals.get('name:Former Fred')).toBe(60)
  })
})

describe('presentation', () => {
  it('formats minutes with hours once there is one', () => {
    expect(formatMinutes(0)).toBe('0m')
    expect(formatMinutes(45)).toBe('45m')
    expect(formatMinutes(425)).toBe('7h 05m')
    expect(formatMinutes(600)).toBe('10h 00m')
  })

  it('gives payroll decimal hours to two places', () => {
    expect(decimalHours(90)).toBe('1.50')
    expect(decimalHours(50)).toBe('0.83')
    expect(decimalHours(0)).toBe('0.00')
  })
})
