/**
 * Block fills for the week timeline.
 *
 * A whole week of work is too much to read job by job, so colour carries the
 * status: the eye should find every job still waiting for parts without
 * reading a single label. The hues match the status badges used in the tables
 * (`src/lib/table-utils.ts`), at a fill strong enough to read as a solid block.
 */

const STATUS_BLOCK_COLORS: Record<string, string> = {
  pending: 'bg-warning/80 text-warning dark:bg-warning/70 dark:text-warning',
  scheduled: 'bg-info/80 text-info dark:bg-info/70 dark:text-info',
  'in-progress': 'bg-info/80 text-info dark:bg-info/70 dark:text-info',
  'waiting-parts': 'bg-warning/80 text-warning dark:bg-warning/70 dark:text-warning',
  completed: 'bg-success/80 text-success dark:bg-success/70 dark:text-success',
  cancelled: 'bg-slate-300/80 text-slate-700 dark:bg-slate-700/70 dark:text-slate-200',
}

const FALLBACK = 'bg-slate-400/80 text-slate-950 dark:bg-slate-600/70 dark:text-slate-50'

/** Inspections spell their statuses with underscores; work orders with dashes. */
export function normalizeStatus(status: string): string {
  return status.replace(/_/g, '-').toLowerCase()
}

export function statusBlockColor(status: string): string {
  return STATUS_BLOCK_COLORS[normalizeStatus(status)] ?? FALLBACK
}
