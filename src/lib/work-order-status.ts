import { AppError } from './errors'

/**
 * Work order lifecycle.
 *
 * `ServiceRecord.status` is a bare `String` column with no database-level
 * vocabulary, and `updateServiceStatus(recordId, status: string)` wrote
 * whatever it was given -- it did not even apply the Zod enum the create path
 * uses. Any string could become a status, and any status could jump straight
 * to any other: a job could go from `pending` to `completed` without ever
 * being started, and an invoice raised against it.
 *
 * Three states are added here to cover what a workshop actually reports.
 * The previous four could not express "the technician stopped", only "the job
 * stopped", so a job waiting on a customer's decision and a job actively being
 * worked looked identical on the board:
 *
 *   paused            the technician stepped away; the job is still theirs
 *   waiting-approval  blocked on the customer, not on us
 *   cancelled         abandoned, and deliberately not the same as completed
 *
 * They are additive -- the original four keep their spellings, so existing
 * rows, saved filters and SMS templates are untouched.
 */

export const WORK_ORDER_STATUSES = [
  'pending',
  'in-progress',
  'paused',
  'waiting-parts',
  'waiting-approval',
  'completed',
  'cancelled',
] as const

export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number]

/**
 * Legal moves.
 *
 * The rule that does the real work: only `pending` and `cancelled` cannot be
 * completed. Every other state implies someone began the job -- you can only
 * reach paused or either waiting state from `in-progress` -- so finishing from
 * there is ordinary, not suspicious. What this forbids is the case that
 * motivated it: `pending -> completed`, which raises an invoice against work
 * nobody ever started.
 *
 * Two permissions worth stating, because both look like mistakes:
 *
 *   completed -> pending       Reopening. Workshops do it: the car comes back,
 *   completed -> in-progress   the fault was not fixed. Forbidding it produces
 *                              duplicate work orders and loses the history. It
 *                              has invoice consequences, so it wants a
 *                              permission rather than a prohibition. Both
 *                              targets are allowed because reopening to the
 *                              queue and picking it straight back up are both
 *                              real -- the work-orders UI already does the
 *                              former.
 *
 *   cancelled -> pending       Cancelling is reversible; a customer changes
 *                              their mind the same afternoon.
 */
const TRANSITIONS: Record<WorkOrderStatus, readonly WorkOrderStatus[]> = {
  pending: ['in-progress', 'cancelled'],
  'in-progress': ['paused', 'waiting-parts', 'waiting-approval', 'completed', 'cancelled'],
  paused: ['in-progress', 'waiting-parts', 'waiting-approval', 'completed', 'cancelled'],
  'waiting-parts': ['in-progress', 'paused', 'waiting-approval', 'completed', 'cancelled'],
  'waiting-approval': ['in-progress', 'paused', 'waiting-parts', 'completed', 'cancelled'],
  completed: ['pending', 'in-progress'],
  cancelled: ['pending'],
}

export function isWorkOrderStatus(value: unknown): value is WorkOrderStatus {
  return typeof value === 'string' && (WORK_ORDER_STATUSES as readonly string[]).includes(value)
}

/**
 * Whether a move is allowed.
 *
 * Two rules that exist for the data rather than for the model:
 *
 *   - Moving to the status you already hold is always allowed. Status buttons
 *     get double-clicked, and a no-op should be a no-op, not an error.
 *   - An unrecognised current status permits any move to a valid one. Rows
 *     predate this vocabulary, imports invent their own, and the database
 *     default is still `completed`. Refusing to let anyone fix such a record
 *     would strand it permanently, which is a worse failure than allowing the
 *     correction.
 */
export function canTransition(from: unknown, to: unknown): boolean {
  if (!isWorkOrderStatus(to)) return false
  if (from === to) return true
  if (!isWorkOrderStatus(from)) return true
  return TRANSITIONS[from].includes(to)
}

/** Valid next states, for rendering only the buttons that can be pressed. */
export function allowedTransitions(from: unknown): readonly WorkOrderStatus[] {
  if (!isWorkOrderStatus(from)) return WORK_ORDER_STATUSES
  return TRANSITIONS[from]
}

/**
 * Enforce a transition, or explain why not.
 *
 * A rejected transition is a CONFLICT rather than a validation failure: the
 * input was well-formed, the record was simply not in a state where it applies
 * -- usually because someone else moved it first.
 */
export function assertTransition(from: unknown, to: unknown): asserts to is WorkOrderStatus {
  if (!isWorkOrderStatus(to)) {
    throw new AppError('VALIDATION_ERROR', `"${String(to)}" is not a work order status`)
  }
  if (!canTransition(from, to)) {
    throw new AppError('CONFLICT', `A job that is "${String(from)}" cannot move to "${to}".`)
  }
}

/**
 * Stage-aware transition validation (ADR-039).
 * Custom statuses inherit their parent stage's transition rules:
 * - A custom status under `completed` stage cannot be reached from `pending`.
 * - Reopen paths (completed -> pending, completed -> in-progress, cancelled -> pending) remain valid.
 */
export function canStageTransition(
  from: { status: string; stage?: string | null },
  to: { status: string; stage?: string | null }
): boolean {
  const fromStage =
    from.stage ??
    (from.status === 'completed' || from.status === 'cancelled'
      ? 'completed'
      : from.status === 'pending'
        ? 'pending'
        : 'in-progress')
  const toStage =
    to.stage ??
    (to.status === 'completed' || to.status === 'cancelled'
      ? 'completed'
      : to.status === 'pending'
        ? 'pending'
        : 'in-progress')

  if (fromStage === 'pending' && toStage === 'completed') {
    return false
  }
  return canTransition(from.status, to.status)
}

export function assertStageTransition(
  from: { status: string; stage?: string | null },
  to: { status: string; stage?: string | null }
): void {
  if (!canStageTransition(from, to)) {
    throw new AppError(
      'CONFLICT',
      `A job in stage "${from.stage || from.status}" cannot move to stage "${to.stage || to.status}".`
    )
  }
  assertTransition(from.status, to.status)
}

/**
 * Is the clock running?
 *
 * The distinction the previous vocabulary could not draw. Labour time accrues
 * only while a technician is actually working, so `paused` and the two waiting
 * states must be excluded -- otherwise a job blocked on a customer's decision
 * over a weekend bills for the weekend.
 */
export function isActiveWork(status: unknown): boolean {
  return status === 'in-progress'
}

/** Stopped, but through no fault of the workshop -- the two are reported apart. */
export function isBlocked(status: unknown): boolean {
  return status === 'waiting-parts' || status === 'waiting-approval'
}

/** Finished, one way or the other. */
export function isTerminal(status: unknown): boolean {
  return status === 'completed' || status === 'cancelled'
}

/**
 * Does this status mean the job is still on the workshop's plate?
 *
 * What the board and the "active jobs" counts should be filtering on.
 */
export function isOpen(status: unknown): boolean {
  return !isTerminal(status)
}
