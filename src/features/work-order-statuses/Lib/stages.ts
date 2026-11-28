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
 * Semantic badge colors from DESIGN.md adhering strictly to WCAG 2.2 AA contrast.
 */
export const SEMANTIC_BADGE_COLORS = [
  'neutral',
  'brand',
  'info',
  'warning',
  'success',
  'destructive',
] as const
export type SemanticBadgeColor = (typeof SEMANTIC_BADGE_COLORS)[number]

/**
 * Colours a status can have: names from the DESIGN.md semantic palette rather than hex
 * values, so a status reads correctly in both light and dark themes with WCAG 2.2 AA contrast.
 * Legacy color names are retained as aliases for backward compatibility.
 */
export const STATUS_COLORS = [
  ...SEMANTIC_BADGE_COLORS,
  'slate',
  'blue',
  'sky',
  'teal',
  'emerald',
  'amber',
  'orange',
  'rose',
  'violet',
] as const
export type StatusColor = (typeof STATUS_COLORS)[number]

/** Written out in full so Tailwind sees every class with curated semantic tokens. */
export const STATUS_COLOR_CLASSES: Record<
  StatusColor,
  { chip: string; dot: string; label: string }
> = {
  neutral: {
    chip: 'border-border bg-muted/60 text-foreground',
    dot: 'bg-muted-foreground',
    label: 'Neutral',
  },
  brand: {
    chip: 'border-brand/30 bg-brand/10 text-brand-text',
    dot: 'bg-brand',
    label: 'Brand',
  },
  info: {
    chip: 'border-info/30 bg-info/10 text-info',
    dot: 'bg-info',
    label: 'Info',
  },
  warning: {
    chip: 'border-warning/30 bg-warning/10 text-warning',
    dot: 'bg-warning',
    label: 'Warning',
  },
  success: {
    chip: 'border-success/30 bg-success/10 text-success',
    dot: 'bg-success',
    label: 'Success',
  },
  destructive: {
    chip: 'border-destructive/30 bg-destructive/10 text-destructive-text',
    dot: 'bg-destructive',
    label: 'Destructive',
  },
  // Backward-compatible aliases mapped cleanly to semantic tokens:
  slate: {
    chip: 'border-border bg-muted/60 text-foreground',
    dot: 'bg-muted-foreground',
    label: 'Neutral',
  },
  blue: { chip: 'border-info/30 bg-info/10 text-info', dot: 'bg-info', label: 'Info (Blue)' },
  sky: { chip: 'border-info/30 bg-info/10 text-info', dot: 'bg-info', label: 'Info (Sky)' },
  teal: {
    chip: 'border-success/30 bg-success/10 text-success',
    dot: 'bg-success',
    label: 'Success (Teal)',
  },
  emerald: {
    chip: 'border-success/30 bg-success/10 text-success',
    dot: 'bg-success',
    label: 'Success (Emerald)',
  },
  amber: {
    chip: 'border-warning/30 bg-warning/10 text-warning',
    dot: 'bg-warning',
    label: 'Warning (Amber)',
  },
  orange: {
    chip: 'border-warning/30 bg-warning/10 text-warning',
    dot: 'bg-warning',
    label: 'Warning (Orange)',
  },
  rose: {
    chip: 'border-destructive/30 bg-destructive/10 text-destructive-text',
    dot: 'bg-destructive',
    label: 'Destructive (Rose)',
  },
  violet: {
    chip: 'border-brand/30 bg-brand/10 text-brand-text',
    dot: 'bg-brand',
    label: 'Brand (Violet)',
  },
}

export function statusColorClasses(color: string | null | undefined) {
  return STATUS_COLOR_CLASSES[(color as StatusColor) ?? 'neutral'] ?? STATUS_COLOR_CLASSES.neutral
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
  activeWork?: boolean
}

/**
 * Clock accrual semantics (ADR-039):
 * - Base status: isActiveWork (only in-progress runs clock).
 * - Custom status: under in-progress stage, custom statuses default to blocked (clock paused)
 *   unless explicitly configured as active work (activeWork: true).
 */
export function isStatusClockRunning(
  status: string,
  customStatus?: { stage: Stage | string; activeWork?: boolean | null } | null
): boolean {
  if (customStatus) {
    if (customStatus.stage === 'in-progress') {
      return customStatus.activeWork === true
    }
    return false
  }
  return status === 'in-progress'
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
