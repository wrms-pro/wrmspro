import 'server-only'

import { randomBytes } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { appUrl } from '@/lib/app-url'
import { getOrgFromAddress, sendOrgMail } from '@/lib/email'
import { wrapEmail, emailButton } from '@/lib/email-layout'
import { escapeHtml } from '@/lib/escape-html'
import { logger } from '@/lib/logger'
import { withTenant } from '@/lib/tenant-db'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import {
  type Busy,
  parseReminderBookingSettings,
  type ReminderBookingSettings,
} from './reminderBooking'

const log = logger.child({ component: 'reminder-booking' })
type Tx = Prisma.TransactionClient

const SETTING_KEY_LIST = [
  SETTING_KEYS.INSPECTION_REMINDERS_ENABLED,
  SETTING_KEYS.INSPECTION_REMINDERS_LEAD_DAYS,
  SETTING_KEYS.INSPECTION_REMINDERS_DIRECT_BOOKING,
  SETTING_KEYS.INSPECTION_REMINDERS_DURATION_MINUTES,
  SETTING_KEYS.INSPECTION_REMINDERS_NOTICE_HOURS,
  SETTING_KEYS.INSPECTION_REMINDERS_WINDOW_DAYS,
  SETTING_KEYS.INSPECTION_REMINDERS_EXPIRY_DAYS,
  SETTING_KEYS.INSPECTION_REMINDERS_DAYS,
  SETTING_KEYS.INSPECTION_REMINDERS_OPEN,
  SETTING_KEYS.INSPECTION_REMINDERS_CLOSE,
  SETTING_KEYS.INSPECTION_REMINDERS_TECHNICIANS,
  SETTING_KEYS.INSPECTION_REMINDERS_FALLBACK_PHONE,
  SETTING_KEYS.TIMEZONE,
  SETTING_KEYS.WORKSHOP_PHONE,
]

export async function loadReminderBookingSettings(tx: Tx, organizationId: string) {
  const rows = await tx.appSetting.findMany({
    where: { organizationId, key: { in: SETTING_KEY_LIST } },
    select: { key: true, value: true },
  })
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]))
  const settings = parseReminderBookingSettings(map)
  // No fallback number set: the workshop's own phone is the obvious one.
  if (!settings.fallbackPhone)
    settings.fallbackPhone = map[SETTING_KEYS.WORKSHOP_PHONE]?.trim() ?? ''
  return settings
}

/** Active technicians who take these bookings, in board order. */
export async function eligibleTechnicians(
  tx: Tx,
  organizationId: string,
  settings: ReminderBookingSettings
) {
  const technicians = await tx.technician.findMany({
    where: { organizationId, isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: { id: true, name: true },
  })
  return settings.technicianIds.length > 0
    ? technicians.filter((t) => settings.technicianIds.includes(t.id))
    : technicians
}

/** Scheduled jobs that occupy those technicians inside the window. */
export async function busyTimes(
  tx: Tx,
  organizationId: string,
  technicianIds: string[],
  from: Date,
  to: Date
): Promise<Busy[]> {
  if (technicianIds.length === 0) return []
  const jobs = await tx.serviceRecord.findMany({
    where: {
      organizationId,
      technicianId: { in: technicianIds },
      status: { notIn: ['completed', 'cancelled'] },
      startDateTime: { not: null, lt: to },
      endDateTime: { not: null, gt: from },
    },
    select: { technicianId: true, startDateTime: true, endDateTime: true },
    take: 2000,
  })
  return jobs.map((job) => ({
    technicianId: job.technicianId as string,
    start: job.startDateTime as Date,
    end: job.endDateTime as Date,
  }))
}

/** A reminder whose link is still live and unused, with what the page shows. */
export async function findBookableReminder(
  tx: Tx,
  organizationId: string,
  token: string,
  now: Date
) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null
  return tx.reminder.findFirst({
    where: {
      organizationId,
      bookingToken: token,
      bookingTokenExpiresAt: { gt: now },
      bookedServiceRecordId: null,
      isCompleted: false,
    },
    select: {
      id: true,
      title: true,
      dueDate: true,
      vehicleId: true,
      vehicle: {
        select: {
          make: true,
          model: true,
          year: true,
          licensePlate: true,
          customerId: true,
          customer: { select: { name: true } },
        },
      },
    },
  })
}

/**
 * Email customers whose vehicle's reminder is coming due, once per due date.
 *
 * Only when the workshop switched it on. A reminder qualifies when it is for a
 * vehicle whose customer has an email address, its due date is within the
 * lead time, and the customer has not been told about this due date yet. A
 * failed send leaves it untouched, so the next run tries again.
 */
export async function emailCustomerReminders(
  organizationId: string,
  now = new Date()
): Promise<number> {
  const { settings, reminders } = await withTenant(organizationId, async (tx) => {
    const settings = await loadReminderBookingSettings(tx, organizationId)
    if (!settings.enabled) return { settings, reminders: [] }
    const horizon = new Date(now.getTime() + settings.leadDays * 86_400_000)
    const reminders = await tx.reminder.findMany({
      where: {
        organizationId,
        isCompleted: false,
        customerNotifiedAt: null,
        bookedServiceRecordId: null,
        dueDate: { not: null, lte: horizon },
        vehicle: { customer: { email: { not: null } } },
      },
      select: {
        id: true,
        title: true,
        dueDate: true,
        vehicle: {
          select: {
            make: true,
            model: true,
            year: true,
            licensePlate: true,
            customer: { select: { name: true, email: true } },
          },
        },
      },
      take: 200,
    })
    return { settings, reminders }
  })
  if (reminders.length === 0) return 0

  let from: string
  try {
    from = await getOrgFromAddress(organizationId)
  } catch (error) {
    log.error('No sender for customer reminders; skipping', { organizationId, err: error })
    return 0
  }

  let sent = 0
  for (const reminder of reminders) {
    const email = reminder.vehicle?.customer?.email
    if (!email || !reminder.vehicle) continue
    const vehicle = `${reminder.vehicle.year} ${reminder.vehicle.make} ${reminder.vehicle.model}${
      reminder.vehicle.licensePlate ? ` (${reminder.vehicle.licensePlate})` : ''
    }`
    const token = randomBytes(24).toString('base64url')
    const expiresAt = new Date(now.getTime() + settings.expiryDays * 86_400_000)
    const link = appUrl(`/book/reminder/${organizationId}/${token}`)
    const due = reminder.dueDate ? reminder.dueDate.toISOString().slice(0, 10) : ''

    const body = settings.directBooking
      ? `<p>${emailButton('Book a time', link)}</p><p style="color:#6b7280;font-size:13px;">This link works for ${settings.expiryDays} days.${
          settings.fallbackPhone ? ` Prefer to call? ${escapeHtml(settings.fallbackPhone)}` : ''
        }</p>`
      : settings.fallbackPhone
        ? `<p>Call us on <strong>${escapeHtml(settings.fallbackPhone)}</strong> to book.</p>`
        : '<p>Reply to this email to book.</p>'

    // The link is stored before the email goes, so a link that reaches the
    // customer always works. The reminder only counts as told once the send
    // succeeds; a failed send is retried next run with a fresh link.
    if (settings.directBooking) {
      await withTenant(organizationId, (tx) =>
        tx.reminder.updateMany({
          where: { id: reminder.id, organizationId, customerNotifiedAt: null },
          data: { bookingToken: token, bookingTokenExpiresAt: expiresAt },
        })
      )
    }

    try {
      await sendOrgMail(organizationId, {
        from,
        to: email,
        subject: `${reminder.title} due for your ${vehicle}`,
        html: wrapEmail(
          `<p>Hi ${escapeHtml(reminder.vehicle.customer?.name ?? '')},</p>
           <p>Your ${escapeHtml(vehicle)} is due for <strong>${escapeHtml(reminder.title)}</strong>${due ? ` on ${due}` : ''}.</p>
           ${body}`,
          {
            headerText: 'Time for your inspection',
            previewText: `${reminder.title} due for your ${vehicle}`,
          }
        ),
      })
    } catch (error) {
      log.error('Customer reminder email failed; will retry next run', {
        organizationId,
        reminderId: reminder.id,
        err: error,
      })
      continue
    }

    await withTenant(organizationId, (tx) =>
      tx.reminder.updateMany({
        where: { id: reminder.id, organizationId, customerNotifiedAt: null },
        data: { customerNotifiedAt: now },
      })
    )
    sent += 1
  }
  return sent
}
