/**
 * Inspection reminder booking: the free slots a customer is offered.
 *
 * Settings are parsed with safe defaults; slots respect opening days and
 * hours, the notice period, the booking window and every eligible
 * technician's existing jobs -- all in the workshop's time zone.
 */
import { describe, expect, it } from 'vitest'
import { freeSlots, parseReminderBookingSettings } from '@/features/vehicles/Lib/reminderBooking'

const base = parseReminderBookingSettings({
  'inspectionReminders.enabled': 'true',
  'inspectionReminders.durationMinutes': '60',
  'inspectionReminders.noticeHours': '0',
  'inspectionReminders.windowDays': '1',
  'inspectionReminders.days': '1,2,3,4,5',
  'inspectionReminders.open': '08:00',
  'inspectionReminders.close': '11:00',
  'workshop.timezone': 'Australia/Sydney',
})

// Monday 28 Sep 2026, 06:00 in Sydney (AEST, +10) = Sunday 20:00 UTC.
const MONDAY_6AM = new Date('2026-09-27T20:00:00Z')
const at = (sydneyTime: string) => new Date(`2026-09-28T${sydneyTime}:00+10:00`)

describe('parseReminderBookingSettings', () => {
  it('uses safe defaults, and is off until switched on', () => {
    const s = parseReminderBookingSettings({})
    expect(s).toMatchObject({
      enabled: false,
      directBooking: true,
      leadDays: 14,
      durationMinutes: 60,
      windowDays: 21,
      expiryDays: 30,
      days: [1, 2, 3, 4, 5],
      open: '08:00',
      close: '17:00',
      timeZone: 'UTC',
    })
  })

  it('ignores nonsense values rather than trusting them', () => {
    const s = parseReminderBookingSettings({
      'inspectionReminders.durationMinutes': '-5',
      'inspectionReminders.open': '25:99',
      'inspectionReminders.days': '1,9,x',
    })
    expect(s.durationMinutes).toBe(60)
    expect(s.open).toBe('08:00')
    expect(s.days).toEqual([1])
  })
})

describe('freeSlots', () => {
  it('offers every half hour a full booking fits inside opening hours', () => {
    const slots = freeSlots({ settings: base, technicianIds: ['t1'], busy: [], now: MONDAY_6AM })
    // Monday 08:00-11:00 with 60-minute bookings: 08:00 ... 10:00 = 5 starts.
    const monday = slots.filter((s) => s.start < at('23:59'))
    expect(monday.map((s) => s.start.toISOString())).toEqual(
      ['08:00', '08:30', '09:00', '09:30', '10:00'].map((t) => at(t).toISOString())
    )
    expect(monday.every((s) => s.end.getTime() - s.start.getTime() === 3_600_000)).toBe(true)
  })

  it('skips a technician who is busy and uses the next one', () => {
    const busy = [{ technicianId: 't1', start: at('08:00'), end: at('09:00') }]
    const slots = freeSlots({ settings: base, technicianIds: ['t1', 't2'], busy, now: MONDAY_6AM })
    expect(slots.find((s) => s.start.getTime() === at('08:00').getTime())?.technicianId).toBe('t2')
    // Touching end-to-start is free again for t1.
    expect(slots.find((s) => s.start.getTime() === at('09:00').getTime())?.technicianId).toBe('t1')
  })

  it('offers nothing when every eligible technician is busy', () => {
    const busy = [{ technicianId: 't1', start: at('07:00'), end: at('12:00') }]
    const slots = freeSlots({ settings: base, technicianIds: ['t1'], busy, now: MONDAY_6AM })
    expect(slots.filter((s) => s.start < at('23:59'))).toEqual([])
  })

  it('respects the notice period and closed days', () => {
    const noticed = freeSlots({
      settings: { ...base, noticeHours: 3 },
      technicianIds: ['t1'],
      busy: [],
      now: MONDAY_6AM,
    })
    expect(noticed[0].start.toISOString()).toBe(at('09:00').toISOString())
    const weekendOnly = freeSlots({
      settings: { ...base, days: [0, 6] },
      technicianIds: ['t1'],
      busy: [],
      now: MONDAY_6AM,
    })
    expect(weekendOnly).toEqual([]) // Mon + Tue in the window, both closed
  })

  it('offers nothing without technicians or with closing before opening', () => {
    expect(freeSlots({ settings: base, technicianIds: [], busy: [], now: MONDAY_6AM })).toEqual([])
    expect(
      freeSlots({
        settings: { ...base, open: '12:00', close: '09:00' },
        technicianIds: ['t1'],
        busy: [],
        now: MONDAY_6AM,
      })
    ).toEqual([])
  })
})
