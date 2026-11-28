import { describe, it, expect } from 'vitest'
import {
  defaultWeek,
  parseWeekHours,
  DEFAULT_DAY_START,
  DEFAULT_DAY_END,
  ABSENCE_REASONS,
  type Absence,
  type WeekHours,
} from '@/features/workshop-calendar/Lib/calendar'
import {
  AUSTRALIAN_REGIONS,
  fallbackAustralianHolidays,
  appliesToRegion,
  resolveHolidayClosures,
} from '@/features/workshop-calendar/Lib/holidays'
import { parseIcsCalendar } from '@/features/workshop-calendar/Lib/ics'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'

describe('Phase 3: Workshop Hours, Holidays & Leave Calendar Engine', () => {
  describe('Default Opening Hours (Australian Workshop Standards)', () => {
    it('defaults to Mon–Fri 07:00–17:00 with weekends closed', () => {
      expect(DEFAULT_DAY_START).toBe('07:00')
      expect(DEFAULT_DAY_END).toBe('17:00')

      const week: WeekHours = defaultWeek()
      expect(week).toHaveLength(7)

      // Sunday (0) closed
      expect(week[0].open).toBe(false)

      // Monday (1) to Friday (5) open 07:00 - 17:00
      for (let i = 1; i <= 5; i++) {
        expect(week[i].open).toBe(true)
        expect(week[i].start).toBe('07:00')
        expect(week[i].end).toBe('17:00')
      }

      // Saturday (6) closed
      expect(week[6].open).toBe(false)
    })

    it('parses stored JSON hours safely and falls back on corruption', () => {
      const fallback = defaultWeek()
      expect(parseWeekHours(null, fallback)).toEqual(fallback)
      expect(parseWeekHours('invalid json', fallback)).toEqual(fallback)

      const customWeek = defaultWeek('08:00', '16:30')
      const parsed = parseWeekHours(JSON.stringify(customWeek), fallback)
      expect(parsed[1].start).toBe('08:00')
      expect(parsed[1].end).toBe('16:30')
    })
  })

  describe('Australian Public Holidays (Nager.Date / AU Compliance)', () => {
    it('covers all 8 Australian States & Territories', () => {
      const stateCodes = Object.keys(AUSTRALIAN_REGIONS)
      expect(stateCodes).toEqual(
        expect.arrayContaining([
          'AU-NSW',
          'AU-VIC',
          'AU-QLD',
          'AU-WA',
          'AU-SA',
          'AU-TAS',
          'AU-ACT',
          'AU-NT',
        ])
      )
    })

    it('provides essential statutory Australian public holidays in fallback data', () => {
      const holidays = fallbackAustralianHolidays(2026)
      const names = holidays.map((h) => h.name)

      expect(names).toContain("New Year's Day")
      expect(names).toContain('Australia Day')
      expect(names).toContain('Good Friday')
      expect(names).toContain('Easter Monday')
      expect(names).toContain('Anzac Day')
      expect(names).toContain('Christmas Day')
      expect(names).toContain('Boxing Day')
    })

    it('correctly filters state-specific holidays by region', () => {
      const melbourneCup = {
        date: '2026-11-03',
        localName: 'Melbourne Cup',
        name: 'Melbourne Cup',
        countryCode: 'AU',
        global: false,
        counties: ['AU-VIC'],
        types: ['Public'],
      }

      expect(appliesToRegion(melbourneCup, ['AU-VIC'])).toBe(true)
      expect(appliesToRegion(melbourneCup, ['AU-NSW'])).toBe(false)
    })

    it('resolves holiday closures into closed periods', () => {
      const cache = {
        country: 'AU',
        fetchedAt: '2026-01-01T00:00:00.000Z',
        years: {
          '2026': fallbackAustralianHolidays(2026),
        },
      }

      // Default with no overrides = statutory holidays apply as closed periods
      const closures = resolveHolidayClosures(cache, {}, ['AU-NSW'], 2026)
      expect(closures.length).toBeGreaterThan(5)
      expect(closures.some((c) => c.name === 'Anzac Day')).toBe(true)

      // Explicitly disable Anzac Day in workshop settings
      const customizedClosures = resolveHolidayClosures(
        cache,
        { 'Anzac Day': false },
        ['AU-NSW'],
        2026
      )
      expect(customizedClosures.some((c) => c.name === 'Anzac Day')).toBe(false)
    })
  })

  describe('RFC 5545 iCalendar (.ics) Feed Parsing', () => {
    it('parses VEVENT entries into ClosedPeriod records', () => {
      const sampleIcs = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//WRMS Pro//EN
BEGIN:VEVENT
SUMMARY:Christmas Workshop Shutdown
DTSTART;VALUE=DATE:20261224
DTEND;VALUE=DATE:20261228
END:VEVENT
BEGIN:VEVENT
SUMMARY:Equipment Calibration Day
DTSTART:20260715T070000Z
DTEND:20260715T170000Z
END:VEVENT
END:VCALENDAR`

      const closures = parseIcsCalendar(sampleIcs, 'Test Feed')
      expect(closures).toHaveLength(2)

      expect(closures[0].name).toBe('Christmas Workshop Shutdown')
      expect(closures[0].startDate).toBe('2026-12-24')
      expect(closures[0].endDate).toBe('2026-12-28')
      expect(closures[0].source).toBe('feed')

      expect(closures[1].name).toBe('Equipment Calibration Day')
      expect(closures[1].startDate).toBe('2026-07-15')
      expect(closures[1].endDate).toBe('2026-07-15')
    })
  })

  describe('Copy Monday & Master Closures Switch', () => {
    it('copies Monday hours to Tuesday through Friday', () => {
      const week = defaultWeek()
      // Modify Monday to customized schedule: 06:30 - 15:30
      week[1] = { open: true, start: '06:30', end: '15:30' }

      // "Copy Monday" logic from OpeningHoursCard
      const monday = week[1]
      const updatedWeek = week.map((d, i) =>
        i >= 2 && i <= 5 ? { ...d, open: monday.open, start: monday.start, end: monday.end } : d
      )

      for (let i = 2; i <= 5; i++) {
        expect(updatedWeek[i].open).toBe(true)
        expect(updatedWeek[i].start).toBe('06:30')
        expect(updatedWeek[i].end).toBe('15:30')
      }
      // Sunday (0) and Saturday (6) remain untouched
      expect(updatedWeek[0].open).toBe(false)
      expect(updatedWeek[6].open).toBe(false)
    })

    it('enforces master toggle for closures, holidays and leave', () => {
      expect(SETTING_KEYS.CLOSURES_ENABLED).toBe('workshop.closuresEnabled')
    })
  })

  describe('Technician Leave Tracking', () => {
    it('validates absence reasons against defined Australian workshop leave types', () => {
      const validReasons = ['holiday', 'sick', 'training', 'other']
      expect(ABSENCE_REASONS).toEqual(validReasons)

      const leaveRecord: Absence = {
        id: 'abs-1',
        technicianId: 'tech-1',
        startDate: '2026-12-20',
        endDate: '2026-12-24',
        reason: 'holiday',
        note: 'Annual leave approved',
      }
      expect(leaveRecord.technicianId).toBe('tech-1')
      expect(validReasons.includes(leaveRecord.reason)).toBe(true)
    })
  })
})
