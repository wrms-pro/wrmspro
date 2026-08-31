'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { assertClosable, summariseLabour, workedMinutes } from '@/lib/labour-time'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { withAuth } from '@/lib/with-auth'
import { clockInSchema, clockOutSchema } from '../Schema/timeEntrySchema'

/**
 * Clocking on and off a job.
 *
 * `ServiceLabor.hours` records what is charged. Nothing recorded what was
 * spent, so the system could not answer how long a job took, how much of that
 * was waiting rather than working, or whether a technician's day adds up.
 * These write the other half.
 *
 * Gated on SERVICES, not WORK_ORDERS, because a time entry is a mutation of a
 * ServiceRecord and every other one is gated the same way. The three
 * WORK_ORDERS checkboxes currently restrict nothing; wiring one of them here
 * would change access for existing roles as a side effect of adding a feature,
 * and that is an open decision recorded in permission-vocabulary.test.ts.
 *
 * The two are deliberately not wired together: stopping a clock does not touch
 * the labour line. What to charge is a decision someone makes, sometimes
 * differing from the time worked, and a clock that silently rewrote the invoice
 * would be worse than no clock at all. `billableMinutes` records that decision
 * when it is made.
 */

/** Postgres unique-violation, raised by the one-open-clock index. */
const UNIQUE_VIOLATION = 'P2002'

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === UNIQUE_VIOLATION
}

/**
 * The technician this action is about.
 *
 * An explicit id wins, so the front desk can start a clock for someone under a
 * car. Otherwise the technician linked to the signed-in user. Someone with no
 * technician record and no explicit id is told so plainly -- an office account
 * has no clock of its own, and silently attributing their time to nobody would
 * make the productivity report quietly wrong.
 */
async function resolveTechnician(
  organizationId: string,
  userId: string,
  explicitId?: string
): Promise<{ id: string; name: string }> {
  if (explicitId) {
    const named = await db.technician.findFirst({
      where: { id: explicitId, organizationId },
      select: { id: true, name: true },
    })
    if (!named) throw new AppError('NOT_FOUND', 'That technician is not in this workshop.')
    return named
  }

  const own = await db.technician.findFirst({
    where: { userId, organizationId },
    select: { id: true, name: true },
  })
  if (!own) {
    throw new AppError(
      'VALIDATION_ERROR',
      'Your account is not linked to a technician, so it has no clock. Pick a technician, or ask an administrator to link your account.'
    )
  }
  return own
}

/** Start the clock on a job. */
export async function clockIn(input: unknown) {
  return withAuth(
    async ({ organizationId, userId }) => {
      const data = clockInSchema.parse(input)

      const record = await db.serviceRecord.findFirst({
        where: { id: data.serviceRecordId, organizationId },
        select: { id: true, status: true, vehicleId: true },
      })
      if (!record) throw new AppError('NOT_FOUND', 'That job was not found.')
      if (record.status === 'completed' || record.status === 'cancelled') {
        throw new AppError('CONFLICT', `This job is ${record.status}. Reopen it before clocking on.`)
      }

      const technician = await resolveTechnician(organizationId, userId, data.technicianId)

      try {
        const entry = await db.timeEntry.create({
          data: {
            serviceRecordId: record.id,
            technicianId: technician.id,
            technicianName: technician.name,
            organizationId,
            startedAt: new Date(),
          },
          select: { id: true, startedAt: true, technicianId: true, technicianName: true },
        })
        if (record.vehicleId) revalidatePath(`/vehicles/${record.vehicleId}`)
        revalidatePath('/work-orders')
        return entry
      } catch (error) {
        // The partial unique index, not a race we can retry: this technician
        // already has a clock running, here or on another job. Two tablets or
        // one double-tapped button would otherwise bill the day twice.
        if (isUniqueViolation(error)) {
          const open = await db.timeEntry.findFirst({
            where: { technicianId: technician.id, endedAt: null },
            select: { serviceRecord: { select: { title: true, invoiceNumber: true } } },
          })
          const job = open?.serviceRecord?.invoiceNumber || open?.serviceRecord?.title
          throw new AppError(
            'CONFLICT',
            job
              ? `${technician.name} is already clocked on to ${job}. Stop that clock first.`
              : `${technician.name} already has a clock running. Stop it first.`
          )
        }
        throw error
      }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ ctx, result }) => ({
        action: 'timeEntry.clockIn',
        entityType: 'TimeEntry',
        entityId: result.id,
        message: `${result.technicianName ?? ctx.userId} clocked on`,
      }),
    }
  )
}

/** Stop a running clock, and say why. */
export async function clockOut(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = clockOutSchema.parse(input)

      const entry = await db.timeEntry.findFirst({
        where: { id: data.timeEntryId, organizationId },
        select: {
          id: true,
          startedAt: true,
          endedAt: true,
          billableMinutes: true,
          technicianName: true,
          serviceRecord: { select: { id: true, vehicleId: true } },
        },
      })
      if (!entry) throw new AppError('NOT_FOUND', 'That time entry was not found.')

      const endedAt = new Date()
      // Throws on an already-stopped entry, an unknown reason, or an end before
      // the start. The rules live in lib/labour-time so they can be tested
      // without a database.
      assertClosable(entry, endedAt, data.reason)

      const updated = await db.timeEntry.update({
        where: { id: entry.id },
        data: {
          endedAt,
          endReason: data.reason,
          billableMinutes: data.billableMinutes ?? null,
          note: data.note ?? null,
        },
        select: { id: true, startedAt: true, endedAt: true, billableMinutes: true, endReason: true },
      })

      if (entry.serviceRecord?.vehicleId) revalidatePath(`/vehicles/${entry.serviceRecord.vehicleId}`)
      revalidatePath('/work-orders')
      return { ...updated, workedMinutes: workedMinutes(updated, endedAt) }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) => ({
        action: 'timeEntry.clockOut',
        entityType: 'TimeEntry',
        entityId: result.id,
        message: `Clocked off after ${result.workedMinutes} minutes (${result.endReason})`,
      }),
    }
  )
}

/**
 * The clock currently running for the signed-in user, if any.
 *
 * Returns null rather than throwing when the account has no technician: a
 * header widget asking "am I clocked on?" should not error for the office.
 */
export async function getMyOpenTimeEntry() {
  return withAuth(
    async ({ organizationId, userId }) => {
      const technician = await db.technician.findFirst({
        where: { userId, organizationId },
        select: { id: true },
      })
      if (!technician) return null

      return db.timeEntry.findFirst({
        where: { technicianId: technician.id, endedAt: null, organizationId },
        select: {
          id: true,
          startedAt: true,
          serviceRecord: { select: { id: true, title: true, invoiceNumber: true } },
        },
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.SERVICES },
      ],
    }
  )
}

/** Every entry on one job, with the totals the labour line is derived from. */
export async function getTimeEntriesForRecord(serviceRecordId: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      if (typeof serviceRecordId !== 'string' || !serviceRecordId) {
        throw new AppError('VALIDATION_ERROR', 'A job id is required.')
      }

      const entries = await db.timeEntry.findMany({
        where: { serviceRecordId, organizationId },
        orderBy: { startedAt: 'desc' },
        select: {
          id: true,
          startedAt: true,
          endedAt: true,
          endReason: true,
          billableMinutes: true,
          note: true,
          technicianId: true,
          technicianName: true,
        },
      })

      // One `now` for the whole summary. Reading the clock per row would let a
      // running entry disagree with the total it is part of.
      const now = new Date()
      return { entries, summary: summariseLabour(entries, now) }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.SERVICES },
      ],
    }
  )
}
