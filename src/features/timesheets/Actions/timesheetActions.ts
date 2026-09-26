'use server'

import { revalidatePath } from 'next/cache'
import type { Prisma } from '@prisma/client'
import { getCachedSession } from '@/lib/cached-session'
import { AppError } from '@/lib/errors'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { OPEN_SERVICE_STATUSES } from '@/lib/service-record'
import { withTenant } from '@/lib/tenant-db'
import {
  addDays,
  type DayRange,
  dayKeyInZone,
  rangeBounds,
  resolvePreset,
  resolveTimeZone,
  stretchMinutes,
  validateRange,
  zonedInstant,
} from '@/lib/timesheet-time'
import { withAuth } from '@/lib/with-auth'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { buildTimesheetView, type TimesheetEntryRow, timesheetCsv } from '../Lib/buildTimesheet'
import { timesheetAccess } from '../Lib/timesheetAccess'
import {
  correctTimeEntrySchema,
  createTimeEntrySchema,
  jobSearchSchema,
  timeEntryIdSchema,
  type TimesheetFilter,
  timesheetFilterSchema,
} from '../Schema/timesheetSchema'

/**
 * Business → Timesheets.
 *
 * Everything here reads and writes the same `time_entries` rows the job-card
 * clock writes -- there is one stream of time, and this is the manager's view
 * of it. Clocking yourself on and off stays in vehicles/Actions/timeEntryActions
 * under the work-order permission; these actions are the payroll side and are
 * gated on TIMESHEETS: READ to look, UPDATE to add, correct, stop or delete.
 *
 * Every correction stamps who made it on the row (adjustedBy*) and writes an
 * audit entry, so a changed timesheet always says who changed it.
 */

type Tx = Prisma.TransactionClient

/** The most entries one page load will draw. Beyond this the page says so. */
const PAGE_ENTRY_LIMIT = 5000
/** The most rows one CSV will carry. Read in pages of EXPORT_BATCH. */
const EXPORT_ROW_LIMIT = 20_000
const EXPORT_BATCH = 1000
/**
 * How far before the range to look for a finished stretch that ran into it.
 * Anything longer was a clock left running for over a fortnight; the running
 * ones are fetched separately and are never missed.
 */
const LOOKBACK_DAYS = 14
/** Clocks running right now, across the workshop. One per technician by index. */
const OPEN_ENTRY_LIMIT = 500

const ENTRY_SELECT = {
  id: true,
  startedAt: true,
  endedAt: true,
  endReason: true,
  note: true,
  source: true,
  technicianId: true,
  technicianName: true,
  adjustedByName: true,
  adjustedAt: true,
  serviceRecord: {
    select: {
      id: true,
      title: true,
      invoiceNumber: true,
      vehicleId: true,
      vehicle: { select: { make: true, model: true, year: true, licensePlate: true } },
    },
  },
} satisfies Prisma.TimeEntrySelect

async function workshopCalendar(tx: Tx, organizationId: string) {
  const settings = await tx.appSetting.findMany({
    where: {
      organizationId,
      key: { in: [SETTING_KEYS.TIMEZONE, SETTING_KEYS.WORKBOARD_WEEK_START_DAY] },
    },
    select: { key: true, value: true },
  })
  const values = new Map(settings.map((setting) => [setting.key, setting.value]))
  const configured = values.get(SETTING_KEYS.TIMEZONE) || null
  const weekStart = Number.parseInt(values.get(SETTING_KEYS.WORKBOARD_WEEK_START_DAY) || '1', 10)
  return {
    timeZone: resolveTimeZone(configured),
    timeZoneConfigured: configured !== null && resolveTimeZone(configured) === configured,
    weekStartDay: Number.isInteger(weekStart) && weekStart >= 0 && weekStart <= 6 ? weekStart : 1,
  }
}

/** The range a filter names: explicit dates win, then a preset, then this week. */
function resolveRange(
  filter: TimesheetFilter,
  now: Date,
  timeZone: string,
  weekStartDay: number
): DayRange {
  if (filter.from && filter.to) {
    const problem = validateRange({ from: filter.from, to: filter.to })
    if (problem) throw new AppError('VALIDATION_ERROR', problem)
    return { from: filter.from, to: filter.to }
  }
  return resolvePreset(filter.preset ?? 'this-week', now, timeZone, weekStartDay)
}

/**
 * Stretches overlapping a window, plus every running clock.
 *
 * Two queries rather than one OR: the finished ones are bounded by a date
 * window on the indexed `startedAt`, and the running ones by the one-open-clock
 * index. Together they cover a clock that has been running since last month,
 * which a single date-window query would miss.
 */
async function entriesOverlapping(
  tx: Tx,
  organizationId: string,
  start: Date,
  end: Date,
  technicianId: string | undefined,
  limit: number
) {
  const technician = technicianId ? { technicianId } : {}
  const [finished, open] = await Promise.all([
    tx.timeEntry.findMany({
      where: {
        organizationId,
        ...technician,
        startedAt: { gte: new Date(start.getTime() - LOOKBACK_DAYS * 86_400_000), lt: end },
        endedAt: { gt: start },
      },
      orderBy: { startedAt: 'desc' },
      take: limit + 1,
      select: ENTRY_SELECT,
    }),
    tx.timeEntry.findMany({
      where: { organizationId, ...technician, endedAt: null },
      orderBy: { startedAt: 'asc' },
      take: OPEN_ENTRY_LIMIT,
      select: ENTRY_SELECT,
    }),
  ])
  const truncated = finished.length > limit
  const entries: TimesheetEntryRow[] = [
    ...open.filter((entry) => entry.startedAt < end),
    ...finished.slice(0, limit),
  ].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
  return { entries, open: open as TimesheetEntryRow[], truncated }
}

function revalidateTimesheetViews(vehicleId?: string | null) {
  revalidatePath('/timesheets')
  revalidatePath('/work-orders')
  if (vehicleId) revalidatePath(`/vehicles/${vehicleId}`)
}

/** Who is making a correction, as the row will remember them. */
async function adjuster(userId: string) {
  const session = await getCachedSession()
  return {
    adjustedById: userId,
    adjustedByName: session?.user?.name || session?.user?.email || null,
    adjustedAt: new Date(),
  }
}

/**
 * Turn the dialog's local date and times into instants.
 *
 * An end earlier than the start means the stretch ran past midnight -- a night
 * shift typed as 22:00 to 02:00 -- so it lands on the next day. Equal times are
 * refused rather than read as twenty-four hours.
 */
function stretchFromInput(
  date: string,
  startTime: string,
  endTime: string,
  timeZone: string
): { startedAt: Date; endedAt: Date | null } {
  const startedAt = zonedInstant(date, startTime, timeZone)
  if (!endTime) return { startedAt, endedAt: null }
  if (endTime === startTime) {
    throw new AppError('VALIDATION_ERROR', 'The end time is the same as the start time.')
  }
  const endDate = endTime < startTime ? addDays(date, 1) : date
  return { startedAt, endedAt: zonedInstant(endDate, endTime, timeZone) }
}

/** Refuse a stretch in the future: a timesheet records time already worked. */
function assertNotFuture(stretch: { startedAt: Date; endedAt: Date | null }, now: Date) {
  // A minute of grace for clocks that disagree about "now".
  const limit = now.getTime() + 60_000
  if (stretch.startedAt.getTime() > limit || (stretch.endedAt?.getTime() ?? 0) > limit) {
    throw new AppError(
      'VALIDATION_ERROR',
      'That time is in the future. Timesheets record time already worked.'
    )
  }
}

/**
 * Refuse a stretch that overlaps another for the same technician.
 *
 * The database only stops two *running* clocks; two finished stretches that
 * overlap would let someone's day hold more hours than it has, and that is
 * exactly what a hand-typed correction produces. `findOverlaps` in
 * labour-time explains the rule; touching end-to-start is not an overlap.
 */
async function assertNoOverlap(
  tx: Tx,
  organizationId: string,
  technicianId: string,
  stretch: { startedAt: Date; endedAt: Date | null },
  timeZone: string,
  excludeId?: string
) {
  const clash = await tx.timeEntry.findFirst({
    where: {
      organizationId,
      technicianId,
      ...(excludeId ? { id: { not: excludeId } } : {}),
      ...(stretch.endedAt ? { startedAt: { lt: stretch.endedAt } } : {}),
      OR: [{ endedAt: null }, { endedAt: { gt: stretch.startedAt } }],
    },
    select: { startedAt: true, endedAt: true },
  })
  if (clash) {
    const day = dayKeyInZone(clash.startedAt, timeZone)
    throw new AppError(
      'CONFLICT',
      clash.endedAt
        ? `This overlaps another entry for the same technician on ${day}. Adjust one of them so they do not overlap.`
        : 'This overlaps a clock that is still running for the same technician. Stop it first.'
    )
  }
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

/** The Timesheets page: grid, headline figures, day groups and running clocks. */
export async function getTimesheet(input: unknown) {
  return withAuth(
    async (ctx) => {
      const filter = timesheetFilterSchema.parse(input ?? {})
      const access = await timesheetAccess(ctx)
      const now = new Date()

      return withTenant(ctx.organizationId, async (tx) => {
        const calendar = await workshopCalendar(tx, ctx.organizationId)
        const range = resolveRange(filter, now, calendar.timeZone, calendar.weekStartDay)
        const { start, end } = rangeBounds(range, calendar.timeZone)

        const technicians = await tx.technician.findMany({
          where: { organizationId: ctx.organizationId },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          select: { id: true, name: true, isActive: true },
        })
        // A technician id from the URL that is not in this workshop filters to
        // nothing rather than being trusted.
        const technicianId =
          filter.technicianId && technicians.some((t) => t.id === filter.technicianId)
            ? filter.technicianId
            : undefined
        if (filter.technicianId && !technicianId) {
          throw new AppError('NOT_FOUND', 'That technician is not in this workshop.')
        }

        const { entries, open, truncated } = await entriesOverlapping(
          tx,
          ctx.organizationId,
          start,
          end,
          technicianId,
          PAGE_ENTRY_LIMIT
        )

        return {
          view: buildTimesheetView({
            entries,
            openEntries: open,
            technicians,
            range,
            timeZone: calendar.timeZone,
            now,
            technicianId,
          }),
          technicians,
          technicianId: technicianId ?? null,
          preset: filter.from && filter.to ? null : (filter.preset ?? 'this-week'),
          timeZoneConfigured: calendar.timeZoneConfigured,
          weekStartDay: calendar.weekStartDay,
          truncated,
          canEdit: access.canEdit,
          now,
        }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.TIMESHEETS },
      ],
    }
  )
}

/**
 * The CSV for the current filter, built on the server.
 *
 * Read in pages rather than one query, and capped, so a year-long export for a
 * large workshop is a bounded amount of work. The cap is reported rather than
 * silently applied.
 */
export async function exportTimesheetCsv(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const filter = timesheetFilterSchema.parse(input ?? {})
      const now = new Date()

      return withTenant(organizationId, async (tx) => {
        const calendar = await workshopCalendar(tx, organizationId)
        const range = resolveRange(filter, now, calendar.timeZone, calendar.weekStartDay)
        const { start, end } = rangeBounds(range, calendar.timeZone)

        if (filter.technicianId) {
          const technician = await tx.technician.findFirst({
            where: { id: filter.technicianId, organizationId },
            select: { id: true },
          })
          if (!technician)
            throw new AppError('NOT_FOUND', 'That technician is not in this workshop.')
        }
        const technician = filter.technicianId ? { technicianId: filter.technicianId } : {}

        const rows: TimesheetEntryRow[] = []
        let cursor: string | undefined
        let more = true
        while (more && rows.length < EXPORT_ROW_LIMIT) {
          const batch = await tx.timeEntry.findMany({
            where: {
              organizationId,
              ...technician,
              startedAt: { gte: new Date(start.getTime() - LOOKBACK_DAYS * 86_400_000), lt: end },
              OR: [{ endedAt: null }, { endedAt: { gt: start } }],
            },
            // Payroll reads oldest first; the id breaks ties so paging is stable.
            orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
            take: EXPORT_BATCH,
            ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
            select: ENTRY_SELECT,
          })
          rows.push(...batch)
          more = batch.length === EXPORT_BATCH
          cursor = batch[batch.length - 1]?.id
        }
        // The limit is a multiple of the batch, so hitting it with a full last
        // batch means there may be more than the file carries.
        const truncated = more && rows.length >= EXPORT_ROW_LIMIT

        return {
          filename: `timesheet_${range.from}_to_${range.to}.csv`,
          csv: timesheetCsv(rows, calendar.timeZone, now),
          rowCount: rows.length,
          truncated,
          range,
        }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.TIMESHEETS },
      ],
      // Payroll data leaving the building is worth a line in the log.
      audit: ({ result }) => ({
        action: 'timeEntry.export',
        entity: 'TimeEntry',
        message: `Exported ${result.rowCount} time entries (${result.range.from} to ${result.range.to})`,
        metadata: { range: result.range, rowCount: result.rowCount, truncated: result.truncated },
      }),
    }
  )
}

/**
 * Jobs to attach a manual entry to, searched by title, invoice number or plate.
 *
 * With no query, the workshop's open jobs, newest first -- the ones someone is
 * most likely to be adding time for.
 */
export async function searchTimesheetJobs(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const { query } = jobSearchSchema.parse(input ?? {})
      return withTenant(organizationId, async (tx) => {
        const records = await tx.serviceRecord.findMany({
          where: query
            ? {
                organizationId,
                OR: [
                  { title: { contains: query, mode: 'insensitive' } },
                  { invoiceNumber: { contains: query, mode: 'insensitive' } },
                  { vehicle: { licensePlate: { contains: query, mode: 'insensitive' } } },
                ],
              }
            : { organizationId, status: { in: [...OPEN_SERVICE_STATUSES] } },
          orderBy: { updatedAt: 'desc' },
          take: 20,
          select: {
            id: true,
            title: true,
            invoiceNumber: true,
            status: true,
            vehicle: { select: { make: true, model: true, year: true, licensePlate: true } },
          },
        })
        return records
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.TIMESHEETS },
      ],
    }
  )
}

// ---------------------------------------------------------------------------
// Corrections
// ---------------------------------------------------------------------------

/** A manager adds time by hand: always marked Manual, always attributed. */
export async function createTimeEntry(input: unknown) {
  return withAuth(
    async ({ organizationId, userId }) => {
      const data = createTimeEntrySchema.parse(input)
      const stamp = await adjuster(userId)
      const now = new Date()

      try {
        const created = await withTenant(organizationId, async (tx) => {
          const calendar = await workshopCalendar(tx, organizationId)

          const technician = await tx.technician.findFirst({
            where: { id: data.technicianId, organizationId },
            select: { id: true, name: true, isActive: true },
          })
          if (!technician)
            throw new AppError('NOT_FOUND', 'That technician is not in this workshop.')

          const record = await tx.serviceRecord.findFirst({
            where: { id: data.serviceRecordId, organizationId },
            select: { id: true, vehicleId: true },
          })
          if (!record) throw new AppError('NOT_FOUND', 'That job was not found.')

          const stretch = stretchFromInput(
            data.date,
            data.startTime,
            data.endTime,
            calendar.timeZone
          )
          assertNotFuture(stretch, now)
          // A running entry is a clock; a deactivated technician cannot start one.
          // Finished time for them is still recordable -- payroll for someone who
          // left last week is exactly when a manager types time in.
          if (!stretch.endedAt && !technician.isActive) {
            throw new AppError(
              'CONFLICT',
              `${technician.name} is deactivated, so they cannot have a running clock. Add an end time.`
            )
          }
          await assertNoOverlap(tx, organizationId, technician.id, stretch, calendar.timeZone)

          const entry = await tx.timeEntry.create({
            data: {
              organizationId,
              serviceRecordId: data.serviceRecordId,
              technicianId: data.technicianId,
              technicianName: technician.name,
              startedAt: stretch.startedAt,
              endedAt: stretch.endedAt,
              endReason: stretch.endedAt ? 'paused' : null,
              note: data.note || null,
              source: 'manual',
              ...stamp,
            },
            select: { id: true, startedAt: true, endedAt: true, technicianName: true },
          })
          return { ...entry, vehicleId: record.vehicleId }
        })

        revalidateTimesheetViews(created.vehicleId)
        return created
      } catch (error) {
        if ((error as { code?: string })?.code === 'P2002') {
          throw new AppError(
            'CONFLICT',
            'That technician already has a clock running. Stop it first.'
          )
        }
        throw error
      }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.TIMESHEETS },
      ],
      audit: ({ result }) => ({
        action: 'timeEntry.create',
        entity: 'TimeEntry',
        entityId: result.id,
        message: `Added a manual time entry for ${result.technicianName ?? 'a technician'}${
          result.endedAt
            ? ` (${stretchMinutes(result.startedAt, result.endedAt)} minutes)`
            : ' (running)'
        }`,
      }),
    }
  )
}

/**
 * Correct an entry's times or note. The technician and the job stay as they
 * are: moving time between people or jobs is a delete and an add, which the
 * audit log then shows as exactly that.
 */
export async function correctTimeEntry(input: unknown) {
  return withAuth(
    async ({ organizationId, userId }) => {
      const data = correctTimeEntrySchema.parse(input)
      const stamp = await adjuster(userId)
      const now = new Date()

      const result = await withTenant(organizationId, async (tx) => {
        const calendar = await workshopCalendar(tx, organizationId)
        const entry = await tx.timeEntry.findFirst({
          where: { id: data.id, organizationId },
          select: {
            id: true,
            startedAt: true,
            endedAt: true,
            endReason: true,
            note: true,
            technicianId: true,
            technicianName: true,
            serviceRecord: { select: { vehicleId: true } },
          },
        })
        if (!entry) throw new AppError('NOT_FOUND', 'That time entry was not found.')

        const stretch = stretchFromInput(data.date, data.startTime, data.endTime, calendar.timeZone)
        // Only a clock that is running may stay open. Reopening a finished
        // stretch would start a clock nobody is standing at.
        if (!stretch.endedAt && entry.endedAt) {
          throw new AppError('VALIDATION_ERROR', 'A stopped entry needs an end time.')
        }
        assertNotFuture(stretch, now)
        if (entry.technicianId) {
          await assertNoOverlap(
            tx,
            organizationId,
            entry.technicianId,
            stretch,
            calendar.timeZone,
            entry.id
          )
        }

        const updated = await tx.timeEntry.update({
          where: { id: entry.id },
          data: {
            startedAt: stretch.startedAt,
            endedAt: stretch.endedAt,
            // Closing a running clock by correcting it gives it the same
            // reason a stop would.
            endReason: stretch.endedAt ? (entry.endReason ?? 'paused') : null,
            note: data.note === undefined ? entry.note : data.note || null,
            ...stamp,
          },
          select: { id: true, startedAt: true, endedAt: true, technicianName: true },
        })
        return {
          updated,
          before: { startedAt: entry.startedAt, endedAt: entry.endedAt, note: entry.note },
          vehicleId: entry.serviceRecord?.vehicleId ?? null,
        }
      })

      revalidateTimesheetViews(result.vehicleId)
      return { ...result.updated, before: result.before }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.TIMESHEETS },
      ],
      audit: ({ result }) => ({
        action: 'timeEntry.correct',
        entity: 'TimeEntry',
        entityId: result.id,
        message: `Corrected a time entry for ${result.technicianName ?? 'a technician'}`,
        metadata: {
          before: result.before,
          after: { startedAt: result.startedAt, endedAt: result.endedAt },
        },
      }),
    }
  )
}

/**
 * Stop someone's running clock now: the forgotten-clock fix.
 *
 * Idempotent. A clock that has already stopped -- the technician got there
 * first -- is reported as such rather than failing, and nothing is changed.
 */
export async function stopTimeEntry(input: unknown) {
  return withAuth(
    async ({ organizationId, userId }) => {
      const { id } = timeEntryIdSchema.parse(input)
      const stamp = await adjuster(userId)

      const result = await withTenant(organizationId, async (tx) => {
        const entry = await tx.timeEntry.findFirst({
          where: { id, organizationId },
          select: {
            id: true,
            startedAt: true,
            endedAt: true,
            technicianName: true,
            serviceRecord: { select: { vehicleId: true } },
          },
        })
        if (!entry) throw new AppError('NOT_FOUND', 'That time entry was not found.')
        if (entry.endedAt) return { ...entry, alreadyStopped: true, minutes: 0 }

        const endedAt = new Date()
        const closed = await tx.timeEntry.updateMany({
          where: { id: entry.id, organizationId, endedAt: null },
          data: { endedAt, endReason: 'paused', ...stamp },
        })
        return {
          ...entry,
          endedAt,
          alreadyStopped: closed.count === 0,
          minutes: stretchMinutes(entry.startedAt, endedAt),
        }
      })

      if (!result.alreadyStopped) revalidateTimesheetViews(result.serviceRecord?.vehicleId)
      return {
        id: result.id,
        technicianName: result.technicianName,
        alreadyStopped: result.alreadyStopped,
        minutes: result.minutes,
      }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.TIMESHEETS },
      ],
      audit: ({ result }) =>
        result.alreadyStopped
          ? null
          : {
              action: 'timeEntry.stop',
              entity: 'TimeEntry',
              entityId: result.id,
              message: `Stopped ${result.technicianName ?? 'a technician'}'s clock after ${result.minutes} minutes`,
            },
    }
  )
}

/** Delete an entry for good. The audit entry keeps what it said. */
export async function deleteTimeEntry(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const { id } = timeEntryIdSchema.parse(input)

      const deleted = await withTenant(organizationId, async (tx) => {
        const entry = await tx.timeEntry.findFirst({
          where: { id, organizationId },
          select: {
            id: true,
            startedAt: true,
            endedAt: true,
            note: true,
            source: true,
            technicianId: true,
            technicianName: true,
            serviceRecordId: true,
            serviceRecord: { select: { vehicleId: true } },
          },
        })
        if (!entry) throw new AppError('NOT_FOUND', 'That time entry was not found.')
        await tx.timeEntry.deleteMany({ where: { id: entry.id, organizationId } })
        return entry
      })

      revalidateTimesheetViews(deleted.serviceRecord?.vehicleId)
      const { serviceRecord: _record, ...snapshot } = deleted
      return snapshot
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.TIMESHEETS },
      ],
      audit: ({ result }) => ({
        action: 'timeEntry.delete',
        entity: 'TimeEntry',
        entityId: result.id,
        message: `Deleted a time entry for ${result.technicianName ?? 'a technician'}`,
        metadata: { deleted: result },
      }),
    }
  )
}
