import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import {
  addDays,
  dayKeyInZone,
  isTimeOfDay,
  resolveTimeZone,
  weekdayOf,
  zonedInstant,
} from '@/lib/timesheet-time'

/**
 * Inspection reminders a customer can book from.
 *
 * Pure: the settings a workshop chose, and the free slots those settings and
 * the technicians' existing jobs leave. The cron, the public booking page and
 * the booking action all read the rules from here, so the slot offered and the
 * slot accepted cannot be decided two different ways.
 */

export type ReminderBookingSettings = {
  enabled: boolean
  /** Days before the due date the customer is emailed. */
  leadDays: number
  /** Offer a link to pick a slot; otherwise the email asks them to call. */
  directBooking: boolean
  durationMinutes: number
  /** Minimum notice before the earliest bookable slot. */
  noticeHours: number
  /** How far ahead a customer may book. */
  windowDays: number
  /** How long the link in the email keeps working. */
  expiryDays: number
  /** Opening days, 0 = Sunday ... 6 = Saturday. */
  days: number[]
  open: string
  close: string
  /** Technicians who take these bookings; empty means every active technician. */
  technicianIds: string[]
  fallbackPhone: string
  timeZone: string
}

const num = (value: string | undefined, fallback: number, min: number, max: number) => {
  const n = Number(value)
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : fallback
}

export function parseReminderBookingSettings(
  s: Record<string, string | undefined>
): ReminderBookingSettings {
  const days = (s[SETTING_KEYS.INSPECTION_REMINDERS_DAYS] ?? '1,2,3,4,5')
    .split(',')
    .map(Number)
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
  const open = s[SETTING_KEYS.INSPECTION_REMINDERS_OPEN]
  const close = s[SETTING_KEYS.INSPECTION_REMINDERS_CLOSE]
  return {
    enabled: s[SETTING_KEYS.INSPECTION_REMINDERS_ENABLED] === 'true',
    leadDays: num(s[SETTING_KEYS.INSPECTION_REMINDERS_LEAD_DAYS], 14, 0, 90),
    directBooking: s[SETTING_KEYS.INSPECTION_REMINDERS_DIRECT_BOOKING] !== 'false',
    durationMinutes: num(s[SETTING_KEYS.INSPECTION_REMINDERS_DURATION_MINUTES], 60, 15, 480),
    noticeHours: num(s[SETTING_KEYS.INSPECTION_REMINDERS_NOTICE_HOURS], 24, 0, 336),
    windowDays: num(s[SETTING_KEYS.INSPECTION_REMINDERS_WINDOW_DAYS], 21, 1, 90),
    expiryDays: num(s[SETTING_KEYS.INSPECTION_REMINDERS_EXPIRY_DAYS], 30, 1, 180),
    days: [...new Set(days)].sort(),
    open: isTimeOfDay(open) ? open : '08:00',
    close: isTimeOfDay(close) ? close : '17:00',
    technicianIds: (s[SETTING_KEYS.INSPECTION_REMINDERS_TECHNICIANS] ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean),
    fallbackPhone: (s[SETTING_KEYS.INSPECTION_REMINDERS_FALLBACK_PHONE] ?? '').trim(),
    timeZone: resolveTimeZone(s[SETTING_KEYS.TIMEZONE]),
  }
}

export type Busy = { technicianId: string; start: Date; end: Date }
export type Slot = { start: Date; end: Date; technicianId: string }

/** Slots are offered on this grid, whatever the duration. */
const STEP_MINUTES = 30
/** More than a customer can read, and a bound on the work. */
const MAX_SLOTS = 300

/**
 * Every free slot in the booking window, earliest first, each with the first
 * eligible technician who is free for the whole of it.
 *
 * A slot must start after the notice period, fit inside opening hours on an
 * opening day, and overlap nothing already scheduled for that technician.
 * Touching end-to-start is not an overlap.
 */
export function freeSlots(args: {
  settings: ReminderBookingSettings
  technicianIds: string[]
  busy: Busy[]
  now: Date
}): Slot[] {
  const { settings, technicianIds, busy, now } = args
  if (technicianIds.length === 0 || settings.days.length === 0 || settings.open >= settings.close)
    return []
  const tz = settings.timeZone
  const earliest = now.getTime() + settings.noticeHours * 3_600_000
  const durationMs = settings.durationMinutes * 60_000
  const busyBy = new Map<string, Busy[]>()
  for (const b of busy) busyBy.set(b.technicianId, [...(busyBy.get(b.technicianId) ?? []), b])

  const slots: Slot[] = []
  const today = dayKeyInZone(now, tz)
  for (let i = 0; i <= settings.windowDays && slots.length < MAX_SLOTS; i++) {
    const day = addDays(today, i)
    if (!settings.days.includes(weekdayOf(day))) continue
    const dayOpen = zonedInstant(day, settings.open, tz).getTime()
    const dayClose = zonedInstant(day, settings.close, tz).getTime()
    for (
      let start = dayOpen;
      start + durationMs <= dayClose && slots.length < MAX_SLOTS;
      start += STEP_MINUTES * 60_000
    ) {
      if (start < earliest) continue
      const end = start + durationMs
      const technicianId = technicianIds.find((id) =>
        (busyBy.get(id) ?? []).every((b) => b.end.getTime() <= start || b.start.getTime() >= end)
      )
      if (technicianId) slots.push({ start: new Date(start), end: new Date(end), technicianId })
    }
  }
  return slots
}
