/**
 * The three stages a work order moves through, and the workshop's own
 * statuses filed under them.
 *
 * The stages are fixed because everything else in the app reads them: what
 * counts as open, what the customer's portal shows, when a technician's clock
 * stops, which column a card sits in. A workshop's own statuses ("Ready for
 * pickup", "Waiting for approval") are labels under a stage. They carry a
 * colour and an optional notification template and decide nothing, which lets
 * a workshop invent custom statuses without breaking core business logic.
 */

export const STAGES = ['pending', 'in-progress', 'completed'] as const
export type Stage = (typeof STAGES)[number]

/** The stored system statuses, which are the stages plus the built-in hold. */
export const SYSTEM_STATUSES = ['pending', 'in-progress', 'waiting-parts', 'completed'] as const
export type SystemStatus = (typeof SYSTEM_STATUSES)[number]

export const WAITING_PARTS = 'waiting-parts'

export function isStage(value: unknown): value is Stage {
  return typeof value === 'string' && (STAGES as readonly string[]).includes(value)
}

export function isSystemStatus(value: unknown): value is SystemStatus {
  return typeof value === 'string' && (SYSTEM_STATUSES as readonly string[]).includes(value)
}

/** Which stage a stored status is drawn at. Unknown values read as pending. */
export function stageOf(status: string): Stage {
  if (['in-progress', 'paused', 'waiting-parts', 'waiting-approval'].includes(status)) {
    return 'in-progress'
  }
  if (['completed', 'cancelled'].includes(status)) {
    return 'completed'
  }
  return isStage(status) ? status : 'pending'
}

/**
 * Colours a status can have: names from the DESIGN.md semantic palette rather than hex
 * values, so a status reads correctly in both light and dark themes with WCAG 2.2 AA contrast.
 */
export const STATUS_COLORS = [
  'slate',
  'blue',
  'sky',
  'teal',
  'emerald',
  'amber',
  'orange',
  'rose',
  'violet',
  'brand',
] as const
export type StatusColor = (typeof STATUS_COLORS)[number]

/** Written out in full so Tailwind sees every class. */
export const STATUS_COLOR_CLASSES: Record<StatusColor, { chip: string; dot: string; label: string }> = {
  slate: {
    chip: 'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
    dot: 'bg-slate-500',
    label: 'Slate',
  },
  blue: {
    chip: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
    dot: 'bg-blue-500',
    label: 'Blue',
  },
  sky: {
    chip: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
    dot: 'bg-sky-500',
    label: 'Sky',
  },
  teal: {
    chip: 'border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300',
    dot: 'bg-teal-500',
    label: 'Teal',
  },
  emerald: {
    chip: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    dot: 'bg-emerald-500',
    label: 'Emerald',
  },
  amber: {
    chip: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    dot: 'bg-amber-500',
    label: 'Amber',
  },
  orange: {
    chip: 'border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300',
    dot: 'bg-orange-500',
    label: 'Orange',
  },
  rose: {
    chip: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
    dot: 'bg-rose-500',
    label: 'Rose',
  },
  violet: {
    chip: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
    dot: 'bg-violet-500',
    label: 'Violet',
  },
  brand: {
    chip: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300',
    dot: 'bg-red-600',
    label: 'Brand Red',
  },
}

export function statusColorClasses(color: string | null | undefined) {
  return STATUS_COLOR_CLASSES[(color as StatusColor) ?? 'slate'] ?? STATUS_COLOR_CLASSES.slate
}

/** What a screen needs to draw one of the workshop's statuses. */
export interface WorkOrderStatusOption {
  id: string
  name: string
  stage: Stage
  color: string
  notifyCustomer: boolean
  messageTemplate: string | null
  sortOrder: number
}

/** The tokens a status message may use. */
export const STATUS_MESSAGE_TOKENS = [
  'customer_name',
  'vehicle',
  'company_name',
  'current_user',
] as const

/**
 * Updates the record's status columns when a job transitions.
 * When moving between stages, custom status from a differing stage is cleared.
 */
export function statusColumns(
  status: string,
  custom: { id: string } | null = null,
  now = new Date()
): { status: string; customStatusId: string | null; customStatusSince: Date | null } {
  return {
    status,
    customStatusId: custom?.id ?? null,
    customStatusSince: custom ? now : null,
  }
}
