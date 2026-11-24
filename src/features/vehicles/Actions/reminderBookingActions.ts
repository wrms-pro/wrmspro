'use server'

import { z } from 'zod'
import { AppError } from '@/lib/errors'
import { notify } from '@/lib/notify'
import { withTenant } from '@/lib/tenant-db'
import { logger } from '@/lib/logger'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { freeSlots } from '../Lib/reminderBooking'
import {
  busyTimes,
  eligibleTechnicians,
  findBookableReminder,
  loadReminderBookingSettings,
} from '../Lib/reminderBookingData'

const log = logger.child({ component: 'reminder-booking' })

const input = z.object({
  organizationId: z.string().min(1).max(64),
  token: z.string().min(20).max(100),
  start: z.string().datetime(),
})

type Result = { success: true; start: string; end: string } | { success: false; error: string }

/**
 * A customer books a slot from an inspection reminder email.
 *
 * The caller is not signed in: the single-use token in the link is the
 * authorisation, and it only works for the workshop in the URL, while it is
 * unexpired and unused. The slot is re-checked against the same rules that
 * offered it, inside the transaction that books it, and the token is claimed
 * conditionally -- so a double-click, a stale page or two customers racing for
 * one technician cannot both book.
 */
export async function bookReminderSlot(raw: unknown): Promise<Result> {
  const parsed = input.safeParse(raw)
  if (!parsed.success) return { success: false, error: 'That booking link is not valid.' }
  const { organizationId, token } = parsed.data
  const start = new Date(parsed.data.start)
  const now = new Date()

  try {
    const booked = await withTenant(organizationId, async (tx) => {
      const reminder = await findBookableReminder(tx, organizationId, token, now)
      if (!reminder || !reminder.vehicleId) {
        throw new AppError('NOT_FOUND', 'This booking link has expired or has already been used.')
      }
      const settings = await loadReminderBookingSettings(tx, organizationId)
      if (!settings.enabled || !settings.directBooking) {
        throw new AppError(
          'CONFLICT',
          'Online booking is not available. Please contact the workshop.'
        )
      }

      const technicians = await eligibleTechnicians(tx, organizationId, settings)
      const windowEnd = new Date(now.getTime() + (settings.windowDays + 2) * 86_400_000)
      const busy = await busyTimes(
        tx,
        organizationId,
        technicians.map((t) => t.id),
        now,
        windowEnd
      )
      const slot = freeSlots({
        settings,
        technicianIds: technicians.map((t) => t.id),
        busy,
        now,
      }).find((s) => s.start.getTime() === start.getTime())
      if (!slot)
        throw new AppError('CONFLICT', 'That time has just been taken. Please pick another.')
      const technician = technicians.find((t) => t.id === slot.technicianId)

      // New jobs take the workshop's tax defaults, as a job created in the app does.
      const taxRows = await tx.appSetting.findMany({
        where: {
          organizationId,
          key: {
            in: [
              SETTING_KEYS.TAX_ENABLED,
              SETTING_KEYS.DEFAULT_TAX_RATE,
              SETTING_KEYS.TAX_INCLUSIVE,
            ],
          },
        },
        select: { key: true, value: true },
      })
      const tax = Object.fromEntries(taxRows.map((r) => [r.key, r.value]))
      const taxRate =
        tax[SETTING_KEYS.TAX_ENABLED] === 'false'
          ? 0
          : Number(tax[SETTING_KEYS.DEFAULT_TAX_RATE]) || 0

      const job = await tx.serviceRecord.create({
        data: {
          organizationId,
          vehicleId: reminder.vehicleId,
          title: reminder.title,
          description: 'Booked by the customer from an inspection reminder.',
          status: 'scheduled',
          serviceDate: slot.start,
          startDateTime: slot.start,
          endDateTime: slot.end,
          technicianId: slot.technicianId,
          techName: technician?.name ?? null,
          taxRate,
          taxInclusive: tax[SETTING_KEYS.TAX_INCLUSIVE] === 'true',
        },
        select: { id: true, vehicleId: true },
      })

      const claimed = await tx.reminder.updateMany({
        where: {
          id: reminder.id,
          organizationId,
          bookingToken: token,
          bookedServiceRecordId: null,
        },
        data: { bookedServiceRecordId: job.id, bookingToken: null, bookingTokenExpiresAt: null },
      })
      // Throwing rolls the job back with it: the link was used a moment ago.
      if (claimed.count === 0) {
        throw new AppError('CONFLICT', 'This booking link has already been used.')
      }
      return { job, slot, reminder }
    })

    await notify({
      organizationId,
      type: 'reminder_booked',
      title: 'Inspection booked',
      message: `${booked.reminder.vehicle?.customer?.name ?? 'A customer'} booked ${booked.reminder.title} for their ${
        booked.reminder.vehicle
          ? `${booked.reminder.vehicle.make} ${booked.reminder.vehicle.model}`
          : 'vehicle'
      }.`,
      entityType: 'ServiceRecord',
      entityId: booked.job.id,
      entityUrl: `/vehicles/${booked.job.vehicleId}/service/${booked.job.id}`,
    })
    // No revalidatePath here: in a server action it also refreshes the page
    // the customer is on, which replaced their confirmation with "this link
    // has been used". The staff pages that show the job render per request.
    return {
      success: true,
      start: booked.slot.start.toISOString(),
      end: booked.slot.end.toISOString(),
    }
  } catch (error) {
    if (error instanceof AppError) return { success: false, error: error.message }
    log.error('Reminder booking failed', { organizationId, err: error })
    return {
      success: false,
      error: 'The booking could not be made. Please try again or contact the workshop.',
    }
  }
}
