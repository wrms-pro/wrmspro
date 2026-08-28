import { AppError } from './errors'

/**
 * Labour time arithmetic.
 *
 * Labour was only ever a billing quantity here: `ServiceLabor.hours` is typed
 * in by hand, so the system recorded what was charged and never what was
 * spent. It could not answer how long a job actually took, how much of that
 * was waiting rather than working, or whether a technician's day adds up --
 * which is every question in the productivity-reporting requirement.
 *
 * Kept separate from the database so the rules can be tested directly. A
 * TimeEntry row is just a start, an optional end, and a reason.
 */

/**
 * Why a clock stopped.
 *
 * Drawn from the work order vocabulary, plus `reassigned` for the case where
 * the job changes hands rather than stopping. The distinction between `break`
 * and the two waiting reasons is the one the old status set could not draw,
 * and it is what separates "the workshop was slow" from "the customer was".
 */
export const TIME_ENTRY_END_REASONS = [
  'paused',
  'break',
  'waiting-parts',
  'waiting-approval',
  'completed',
  'reassigned',
] as const

export type TimeEntryEndReason = (typeof TIME_ENTRY_END_REASONS)[number]

export function isEndReason(value: unknown): value is TimeEntryEndReason {
  return typeof value === 'string' && (TIME_ENTRY_END_REASONS as readonly string[]).includes(value)
}

/** The shape this module needs; the Prisma row is a superset. */
export type TimeEntryLike = {
  startedAt: Date
  endedAt: Date | null
  billableMinutes: number | null
  endReason?: string | null
  technicianId?: string | null
}

/** Whole minutes between two instants, never negative. */
function minutesBetween(from: Date, to: Date): number {
  return Math.max(0, Math.round((to.getTime() - from.getTime()) / 60_000))
}

/**
 * Minutes actually worked in one entry.
 *
 * An open entry is measured against `now`, so a running clock reads correctly
 * without needing to be closed first. `now` is a parameter rather than read
 * from the clock inside, because a function that reads the time cannot be
 * tested and a report that recomputes "now" per row is inconsistent with
 * itself.
 */
export function workedMinutes(entry: TimeEntryLike, now: Date): number {
  return minutesBetween(entry.startedAt, entry.endedAt ?? now)
}

/**
 * Minutes to bill for one entry.
 *
 * `billableMinutes` overrides the measured time when it is set -- goodwill, a
 * warranty job, a trainee taking twice as long. Null means bill what was
 * worked. An open entry bills nothing: time still being spent has not been
 * agreed, and letting a running clock inflate an invoice is how a job gets
 * billed for a weekend nobody worked.
 */
export function billableMinutesOf(entry: TimeEntryLike, now: Date): number {
  if (entry.billableMinutes !== null && entry.billableMinutes !== undefined) {
    return Math.max(0, entry.billableMinutes)
  }
  if (!entry.endedAt) return 0
  return workedMinutes(entry, now)
}

export type LabourSummary = {
  /** Minutes on the clock, including any entry still running. */
  workedMinutes: number
  /** Minutes that will be charged. Excludes running entries. */
  billableMinutes: number
  /** Minutes lost to reasons outside the workshop's control. */
  blockedMinutes: number
  /** Whether a clock is currently running. */
  isRunning: boolean
  entryCount: number
  /** Convenience for the labour line: billable minutes as decimal hours, 2 dp. */
  billableHours: number
}

/**
 * Roll a set of entries into the numbers a job card and a report both need.
 *
 * `blockedMinutes` counts entries that *ended* because of a customer or a
 * supplier. It is deliberately not subtracted from the worked total: the
 * technician really was working during that entry -- the block is what stopped
 * them. It answers "why did this job take three days" rather than adjusting
 * what was spent.
 */
export function summariseLabour(entries: TimeEntryLike[], now: Date): LabourSummary {
  let worked = 0
  let billable = 0
  let blocked = 0
  let running = false

  for (const entry of entries) {
    const entryWorked = workedMinutes(entry, now)
    worked += entryWorked
    billable += billableMinutesOf(entry, now)
    if (entry.endReason === 'waiting-parts' || entry.endReason === 'waiting-approval') {
      blocked += entryWorked
    }
    if (!entry.endedAt) running = true
  }

  return {
    workedMinutes: worked,
    billableMinutes: billable,
    blockedMinutes: blocked,
    isRunning: running,
    entryCount: entries.length,
    // Rounded here rather than at each call site, so the labour line and the
    // report cannot disagree about the same job.
    billableHours: Math.round((billable / 60) * 100) / 100,
  }
}

/**
 * Overlapping entries for one technician.
 *
 * The database refuses two *open* entries for the same person (a partial
 * unique index), which is the case that matters live. This catches the rest:
 * closed entries that overlap, which arrive through backdated corrections and
 * imports, and which would otherwise let a technician's day total more hours
 * than it contains.
 *
 * Entries that merely touch -- one ending exactly as the next begins -- are not
 * an overlap. That is the normal shape of pause-then-resume.
 */
export function findOverlaps(entries: TimeEntryLike[], now: Date): Array<[number, number]> {
  const ordered = entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => a.entry.startedAt.getTime() - b.entry.startedAt.getTime())

  const overlaps: Array<[number, number]> = []
  for (let i = 0; i < ordered.length - 1; i++) {
    const current = ordered[i]
    const currentEnd = (current.entry.endedAt ?? now).getTime()
    for (let j = i + 1; j < ordered.length; j++) {
      const next = ordered[j]
      if (next.entry.startedAt.getTime() >= currentEnd) break
      overlaps.push(
        current.index < next.index ? [current.index, next.index] : [next.index, current.index]
      )
    }
  }
  return overlaps
}

/**
 * Check an entry may be closed, and with what.
 *
 * Rejects closing an already-closed entry as a CONFLICT rather than a
 * validation failure: the request was well-formed, the entry had simply been
 * closed already -- usually because the technician tapped twice, or closed it
 * on another device.
 */
export function assertClosable(
  entry: TimeEntryLike,
  endedAt: Date,
  reason: unknown
): asserts reason is TimeEntryEndReason {
  if (entry.endedAt) {
    throw new AppError('CONFLICT', 'That time entry has already been stopped.')
  }
  if (!isEndReason(reason)) {
    throw new AppError('VALIDATION_ERROR', `"${String(reason)}" is not a reason for stopping work`)
  }
  if (endedAt.getTime() < entry.startedAt.getTime()) {
    throw new AppError('VALIDATION_ERROR', 'A time entry cannot end before it started.')
  }
}
