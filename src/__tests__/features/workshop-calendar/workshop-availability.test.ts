import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  defaultWeek,
  isWorkshopOpenOnDay,
  getOpenIntervalsOnDay,
  type WorkshopCalendar,
} from '@/features/workshop-calendar/Lib/calendar'
import {
  appliesToRegion,
  fallbackAustralianHolidays,
  resolveHolidayClosures,
} from '@/features/workshop-calendar/Lib/holidays'

describe('workshop calendar availability engine', () => {
  const baseCalendar: WorkshopCalendar = {
    timeZone: 'Australia/Sydney',
    week: defaultWeek('08:00', '17:00', false), // Mon-Fri open, Sat-Sun closed
    closures: [
      {
        name: 'Workshop Renovation',
        source: 'closure',
        startDate: '2026-11-25',
        endDate: '2026-11-26',
      },
      {
        name: 'Early Close Friday',
        source: 'closure',
        startDate: '2026-11-27',
        endDate: '2026-11-27',
        startTime: '14:00',
        endTime: '17:00',
      },
    ],
    absences: [
      {
        id: 'abs-1',
        technicianId: 'tech-1',
        startDate: '2026-11-23',
        endDate: '2026-11-24',
        reason: 'holiday',
      },
    ],
  }

  it('marks regular weekends as closed', () => {
    // 2026-11-22 is Sunday
    const res = isWorkshopOpenOnDay('2026-11-22', baseCalendar)
    expect(res.open).toBe(false)
    expect(res.reason).toBe('Regular closed day')
  })

  it('marks regular weekdays as open when no closure applies', () => {
    // 2026-11-23 is Monday
    const res = isWorkshopOpenOnDay('2026-11-23', baseCalendar)
    expect(res.open).toBe(true)
  })

  it('marks day as closed when covered by full-day closure', () => {
    // 2026-11-25 is Wednesday (renovation)
    const res = isWorkshopOpenOnDay('2026-11-25', baseCalendar)
    expect(res.open).toBe(false)
    expect(res.reason).toBe('Workshop Renovation')
  })

  it('computes correct open intervals for standard open day', () => {
    const intervals = getOpenIntervalsOnDay('2026-11-23', baseCalendar)
    expect(intervals).toHaveLength(1)
    expect(intervals[0].start).toBeInstanceOf(Date)
    expect(intervals[0].end).toBeInstanceOf(Date)
    // 17:00 - 08:00 = 9 hours
    const durationHours = (intervals[0].end.getTime() - intervals[0].start.getTime()) / 3_600_000
    expect(durationHours).toBe(9)
  })

  it('computes truncated interval for partial day closure', () => {
    // 2026-11-27 is Friday, closed from 14:00 to 17:00
    const intervals = getOpenIntervalsOnDay('2026-11-27', baseCalendar)
    expect(intervals).toHaveLength(1)
    const durationHours = (intervals[0].end.getTime() - intervals[0].start.getTime()) / 3_600_000
    // 08:00 to 14:00 = 6 hours
    expect(durationHours).toBe(6)
  })

  it('returns empty intervals on weekend or full closure', () => {
    expect(getOpenIntervalsOnDay('2026-11-22', baseCalendar)).toEqual([])
    expect(getOpenIntervalsOnDay('2026-11-25', baseCalendar)).toEqual([])
  })

  it('handles Australia/Sydney DST boundaries cleanly', () => {
    // Australia/Sydney AEDT transition: first Sunday in October
    // 2026-10-05 (Monday after DST start): normal workshop hours 08:00 to 17:00
    const intervalsOct = getOpenIntervalsOnDay('2026-10-05', baseCalendar)
    expect(intervalsOct).toHaveLength(1)
    const durationOct = (intervalsOct[0].end.getTime() - intervalsOct[0].start.getTime()) / 3_600_000
    expect(durationOct).toBe(9)

    // Australia/Sydney AEST transition: first Sunday in April
    // 2026-04-06 (Monday after DST end): normal workshop hours 08:00 to 17:00
    const intervalsApr = getOpenIntervalsOnDay('2026-04-06', baseCalendar)
    expect(intervalsApr).toHaveLength(1)
    const durationApr = (intervalsApr[0].end.getTime() - intervalsApr[0].start.getTime()) / 3_600_000
    expect(durationApr).toBe(9)
  })
})

describe('Australian public holidays logic', () => {
  it('generates essential Australian public holidays for any year', () => {
    const holidays = fallbackAustralianHolidays(2026)
    const names = holidays.map((h) => h.name)

    expect(names).toContain("New Year's Day")
    expect(names).toContain('Australia Day')
    expect(names).toContain('Anzac Day')
    expect(names).toContain('Christmas Day')
    expect(names).toContain('Boxing Day')
    expect(holidays.every((h) => h.countryCode === 'AU')).toBe(true)
  })

  it('filters holidays by Australian state/territory region', () => {
    const nationalHoliday = {
      date: '2026-01-26',
      localName: 'Australia Day',
      name: 'Australia Day',
      countryCode: 'AU',
      global: true,
      counties: null,
      types: ['Public'],
    }
    const qldHoliday = {
      date: '2026-05-04',
      localName: 'Labour Day',
      name: 'Labour Day',
      countryCode: 'AU',
      global: false,
      counties: ['AU-QLD'],
      types: ['Public'],
    }

    expect(appliesToRegion(nationalHoliday, ['AU-NSW'])).toBe(true)
    expect(appliesToRegion(qldHoliday, ['AU-QLD'])).toBe(true)
    expect(appliesToRegion(qldHoliday, ['AU-NSW'])).toBe(false)
  })

  it('resolves active holiday closures adhering to user opt-outs', () => {
    const cache = {
      country: 'AU',
      fetchedAt: '2026-01-01T00:00:00.000Z',
      years: {
        '2026': fallbackAustralianHolidays(2026),
      },
    }

    // Opt out of Australia Day
    const choices = { 'Australia Day': false }
    const closures = resolveHolidayClosures(cache, choices, ['AU-NSW'], 2026)

    const names = closures.map((c) => c.name)
    expect(names).toContain("New Year's Day")
    expect(names).not.toContain('Australia Day')
    expect(names).toContain('Anzac Day')
  })
})
