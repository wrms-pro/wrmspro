'use server'

import { revalidatePath } from 'next/cache'
import { AppError } from '@/lib/errors'
import { assertClosable, summariseLabour, workedMinutes } from '@/lib/labour-time'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { timesheetAccess } from '@/features/timesheets/Lib/timesheetAccess'
import { clockInSchema, clockOutSchema, stopMyClockSchema } from '../Schema/timeEntrySchema'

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

/** Every page that shows clocked time, so a clock change reaches all of them. */
function revalidateClockViews(vehicleId: string | null | undefined) {
  if (vehicleId) revalidatePath(`/vehicles/${vehicleId}`)
  revalidatePath('/work-orders')
  revalidatePath('/timesheets')
}

/** How a job is named in a message: its invoice number, else its title. */
function jobLabel(record: { title: string | null; invoiceNumber: string | null } | null) {
  return record?.invoiceNumber || record?.title || null
}

/** Postgres unique-violation, raised by the one-open-clock index. */
const UNIQUE_VIOLATION = 'P2002'

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: string }).code === UNIQUE_VIOLATION
  )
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
): Promise<{ id: string; name: string; isActive: boolean }> {
  // Declares the tenant itself rather than trusting the caller to have done
  // it. withTenant is reentrant, so inside a caller's block this joins that
  // transaction instead of opening a second one -- which makes the helper
  // correct either way at no cost.
  return withTenant(organizationId, async (tx) => {
    if (explicitId) {
      const named = await tx.technician.findFirst({
        where: { id: explicitId, organizationId },
        select: { id: true, name: true, isActive: true },
      })
      if (!named) throw new AppError('NOT_FOUND', 'That technician is not in this workshop.')
      return named
    }

    const own = await tx.technician.findFirst({
      where: { userId, organizationId },
      select: { id: true, name: true, isActive: true },
    })
    if (!own) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Your account is not linked to a technician, so it has no clock. Pick a technician, or ask an administrator to link your account.'
      )
    }
    return own
  })
}

/**
 * Start the clock on a job.
 *
 * One clock per person, and the rules for a second start are the ones a
 * workshop expects:
 *
 *  - the same job again is a no-op that returns the running entry, so a
 *    double-tap or a second tablet cannot fail or open a duplicate;
 *  - another job is refused, naming it, unless `switch` is set -- then the
 *    first clock stops and this one starts in the same transaction;
 *  - a deactivated technician keeps their history but cannot start anything.
 *
 * The partial unique index is still what makes this safe. Two switches racing
 * each other can both close the old entry, but only one of them can insert the
 * new open one; the other gets the unique violation, its transaction rolls
 * back, and it is told the clock is already running.
 */
export async function clockIn(input: unknown) {
  return withAuth(
    async ({ organizationId, userId }) => {
      const data = clockInSchema.parse(input)

      // The technician is resolved inside the transaction but held out here,
      // because the catch below needs the name after the transaction is gone.
      // Rollback undoes database work, not local variables.
      let technician: { id: string; name: string; isActive: boolean } | undefined

      try {
        const outcome = await withTenant(organizationId, async (tx) => {
          const record = await tx.serviceRecord.findFirst({
            where: { id: data.serviceRecordId, organizationId },
            select: { id: true, status: true, vehicleId: true },
          })
          if (!record) throw new AppError('NOT_FOUND', 'That job was not found.')
          if (record.status === 'completed' || record.status === 'cancelled') {
            throw new AppError(
              'CONFLICT',
              `This job is ${record.status}. Reopen it before clocking on.`
            )
          }

          technician = await resolveTechnician(organizationId, userId, data.technicianId)
          if (technician.isActive === false) {
            throw new AppError(
              'CONFLICT',
              `${technician.name} is deactivated. Their past time is kept, but they cannot start a new clock.`
            )
          }

          const open = await tx.timeEntry.findFirst({
            where: { technicianId: technician.id, endedAt: null, organizationId },
            select: {
              id: true,
              startedAt: true,
              technicianId: true,
              technicianName: true,
              serviceRecordId: true,
              serviceRecord: { select: { title: true, invoiceNumber: true, vehicleId: true } },
            },
          })

          if (open && open.serviceRecordId === record.id) {
            return {
              entry: {
                id: open.id,
                startedAt: open.startedAt,
                technicianId: open.technicianId,
                technicianName: open.technicianName,
              },
              vehicleId: record.vehicleId,
              alreadyRunning: true,
              switchedFrom: null,
            }
          }

          let switchedFrom: { id: string; job: string | null; vehicleId: string | null } | null =
            null
          if (open) {
            const job = jobLabel(open.serviceRecord ?? null)
            if (!data.switch) {
              throw new AppError(
                'CONFLICT',
                job
                  ? `${technician.name} is already clocked on to ${job}. Switch to this job to stop that clock, or stop it first.`
                  : `${technician.name} already has a clock running. Switch to this job, or stop it first.`
              )
            }
            // Conditional on still being open, so a stop that landed a moment
            // earlier is not overwritten with a later end.
            await tx.timeEntry.updateMany({
              where: { id: open.id, organizationId, endedAt: null },
              data: { endedAt: new Date(), endReason: 'paused' },
            })
            switchedFrom = { id: open.id, job, vehicleId: open.serviceRecord?.vehicleId ?? null }
          }

          const created = await tx.timeEntry.create({
            data: {
              serviceRecordId: record.id,
              technicianId: technician.id,
              technicianName: technician.name,
              organizationId,
              startedAt: new Date(),
              source: data.source ?? 'web',
            },
            select: { id: true, startedAt: true, technicianId: true, technicianName: true },
          })
          return {
            entry: created,
            vehicleId: record.vehicleId,
            alreadyRunning: false,
            switchedFrom,
          }
        })

        // After commit. Revalidating from inside would advertise a write that
        // a later statement could still roll back.
        revalidateClockViews(outcome.vehicleId)
        if (outcome.switchedFrom) revalidateClockViews(outcome.switchedFrom.vehicleId)
        return {
          ...outcome.entry,
          alreadyRunning: outcome.alreadyRunning,
          switchedFrom: outcome.switchedFrom
            ? { id: outcome.switchedFrom.id, job: outcome.switchedFrom.job }
            : null,
        }
      } catch (error) {
        // The partial unique index, not a race we can retry: this technician
        // already has a clock running, here or on another job. Two tablets or
        // one double-tapped button would otherwise bill the day twice.
        if (isUniqueViolation(error) && technician) {
          // Deliberately a second transaction. A unique violation aborts the
          // one it happened in -- Postgres refuses every further statement on
          // that connection until it ends -- so asking "which job, then?"
          // inside the catch above would replace this helpful message with a
          // raw "current transaction is aborted".
          const open = await withTenant(organizationId, (tx) =>
            tx.timeEntry.findFirst({
              where: { technicianId: technician!.id, endedAt: null, organizationId },
              select: { serviceRecord: { select: { title: true, invoiceNumber: true } } },
            })
          )
          const job = jobLabel(open?.serviceRecord ?? null)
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
      // A repeat start on the running job changed nothing, so it logs nothing.
      audit: ({ ctx, result }) =>
        result.alreadyRunning
          ? null
          : {
              action: 'timeEntry.clockIn',
              entity: 'TimeEntry',
              entityId: result.id,
              message: result.switchedFrom
                ? `${result.technicianName ?? ctx.userId} switched jobs${result.switchedFrom.job ? ` from ${result.switchedFrom.job}` : ''} and clocked on`
                : `${result.technicianName ?? ctx.userId} clocked on`,
              metadata: result.switchedFrom
                ? { stoppedEntryId: result.switchedFrom.id }
                : undefined,
            },
    }
  )
}

/** Stop a running clock, and say why. */
export async function clockOut(input: unknown) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const data = clockOutSchema.parse(input)

        const entry = await tx.timeEntry.findFirst({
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

        const updated = await tx.timeEntry.update({
          where: { id: entry.id },
          data: {
            endedAt,
            endReason: data.reason,
            billableMinutes: data.billableMinutes ?? null,
            note: data.note ?? null,
          },
          select: {
            id: true,
            startedAt: true,
            endedAt: true,
            billableMinutes: true,
            endReason: true,
          },
        })

        revalidateClockViews(entry.serviceRecord?.vehicleId)
        return { ...updated, workedMinutes: workedMinutes(updated, endedAt) }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) => ({
        action: 'timeEntry.clockOut',
        entity: 'TimeEntry',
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
    async ({ organizationId, userId }) =>
      withTenant(organizationId, async (tx) => {
        const technician = await tx.technician.findFirst({
          where: { userId, organizationId },
          select: { id: true },
        })
        if (!technician) return null

        return tx.timeEntry.findFirst({
          where: { technicianId: technician.id, endedAt: null, organizationId },
          select: {
            id: true,
            startedAt: true,
            technicianName: true,
            serviceRecord: {
              select: { id: true, title: true, invoiceNumber: true, vehicleId: true },
            },
          },
        })
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SERVICES }],
    }
  )
}

/**
 * Stop the signed-in user's own clock, whatever job it is on.
 *
 * For the always-visible clock in the app chrome, which knows there is a clock
 * but should not have to hold its id. Stopping when nothing is running is not
 * an error -- the clock was stopped on another device a moment ago, or the tab
 * is stale -- so it returns null rather than failing.
 *
 * Gated like clocking on: stopping your own clock is a change to your own job,
 * not a timesheet correction.
 */
export async function stopMyClock(input?: unknown) {
  return withAuth(
    async ({ organizationId, userId }) => {
      const data = stopMyClockSchema.parse(input)
      const stopped = await withTenant(organizationId, async (tx) => {
        const technician = await tx.technician.findFirst({
          where: { userId, organizationId },
          select: { id: true },
        })
        if (!technician) return null

        const open = await tx.timeEntry.findFirst({
          where: { technicianId: technician.id, endedAt: null, organizationId },
          select: {
            id: true,
            startedAt: true,
            technicianName: true,
            serviceRecord: { select: { vehicleId: true } },
          },
        })
        if (!open) return null

        const endedAt = new Date()
        // Conditional on still being open: a stop that raced this one wins,
        // and this one quietly becomes the no-op it should be.
        const closed = await tx.timeEntry.updateMany({
          where: { id: open.id, organizationId, endedAt: null },
          data: { endedAt, endReason: data?.reason ?? 'paused' },
        })
        if (closed.count === 0) return null
        return {
          id: open.id,
          technicianName: open.technicianName,
          vehicleId: open.serviceRecord?.vehicleId ?? null,
          workedMinutes: workedMinutes(
            { startedAt: open.startedAt, endedAt, billableMinutes: null },
            endedAt
          ),
        }
      })

      if (stopped) revalidateClockViews(stopped.vehicleId)
      return stopped
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) =>
        result
          ? {
              action: 'timeEntry.clockOut',
              entity: 'TimeEntry',
              entityId: result.id,
              message: `${result.technicianName ?? 'Technician'} clocked off after ${result.workedMinutes} minutes`,
            }
          : null,
    }
  )
}

/** Every entry on one job, with the totals the labour line is derived from. */
export async function getTimeEntriesForRecord(serviceRecordId: unknown) {
  return withAuth(
    async (ctx) => {
      const { organizationId } = ctx
      const access = await timesheetAccess(ctx)
      return withTenant(organizationId, async (tx) => {
        if (typeof serviceRecordId !== 'string' || !serviceRecordId) {
          throw new AppError('VALIDATION_ERROR', 'A job id is required.')
        }

        const entries = await tx.timeEntry.findMany({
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
            source: true,
            adjustedByName: true,
            adjustedAt: true,
          },
        })

        // One `now` for the whole summary. Reading the clock per row would let a
        // running entry disagree with the total it is part of.
        const now = new Date()
        return {
          entries,
          summary: summariseLabour(entries, now),
          // Whether this viewer may correct these stretches. Rendering only:
          // the correction actions check it again for themselves.
          canEditTimesheets: access.canEdit,
        }
      })
    },
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SERVICES }],
    }
  )
}
