import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'

/**
 * The messages a workshop sends a customer, defined once.
 *
 * ## Why this exists
 *
 * The list of message templates lived in four places: the setting keys in
 * `settingsSchema`, the default text in `lib/sms-templates.ts`, the key array
 * inside `getSmsTemplates`, and the field list in the templates settings
 * screen. Four lists that had to agree, with nothing checking that they did.
 *
 * They did not. `settingsSchema` declares five `TELEGRAM_TEMPLATE_*` keys and
 * every other list stops at SMS — so a workshop could not set a Telegram
 * template, nothing would have read one if they had, and the settings
 * vocabulary was promising a feature that did not exist anywhere else in the
 * codebase.
 *
 * One registry. A channel that has no wording for a message simply has no
 * entry for it, which is a different and visible thing from a key nobody reads.
 *
 * ## Variables
 *
 * Placeholders are `{snake_case}`. An unknown placeholder is left as written
 * rather than blanked: a customer receiving "Your invoice {share_link}" is a
 * bug report, and one receiving "Your invoice " is a mystery.
 */

export const MESSAGE_KINDS = [
  'invoiceReady',
  'quoteReady',
  'inspectionReady',
  'statusInProgress',
  'statusWaitingParts',
  'statusReady',
  'statusCompleted',
  'paymentReceived',
] as const

export type MessageKind = (typeof MESSAGE_KINDS)[number]

/** Channels whose wording a workshop can edit. */
export const TEMPLATE_CHANNELS = ['sms', 'telegram'] as const

export type TemplateChannel = (typeof TEMPLATE_CHANNELS)[number]

/** The link-carrying messages all take the same four. */
const SHARE_VARIABLES = ['share_link', 'company_name', 'customer_name', 'current_user'] as const

/** The status messages carry no link, but do name the vehicle. */
const STATUS_VARIABLES = ['company_name', 'customer_name', 'current_user', 'vehicle'] as const

export interface MessageTemplate {
  kind: MessageKind
  /**
   * Setting key per channel. A channel absent here has no template for this
   * message and falls back to whatever the caller composed.
   */
  settingKey: Partial<Record<TemplateChannel, string>>
  /** Wording per channel, used when the workshop has not set its own. */
  fallback: Partial<Record<TemplateChannel, string>>
  variables: readonly string[]
}

export const MESSAGE_TEMPLATES: readonly MessageTemplate[] = [
  {
    kind: 'invoiceReady',
    settingKey: {
      sms: SETTING_KEYS.SMS_TEMPLATE_INVOICE_READY,
      telegram: SETTING_KEYS.TELEGRAM_TEMPLATE_INVOICE_READY,
    },
    fallback: {
      sms: 'Your invoice is ready. View it here: {share_link}',
      telegram: 'Your invoice is ready. View it here: {share_link}',
    },
    variables: SHARE_VARIABLES,
  },
  {
    kind: 'quoteReady',
    settingKey: {
      sms: SETTING_KEYS.SMS_TEMPLATE_QUOTE_READY,
      telegram: SETTING_KEYS.TELEGRAM_TEMPLATE_QUOTE_READY,
    },
    fallback: {
      sms: 'Your quote is ready for review. View it here: {share_link}',
      telegram: 'Your quote is ready for review. View it here: {share_link}',
    },
    variables: SHARE_VARIABLES,
  },
  {
    kind: 'inspectionReady',
    // No Telegram key is declared for this one. Left absent rather than
    // invented: adding a setting key is a decision about what the product
    // offers, not a symmetry exercise.
    settingKey: { sms: SETTING_KEYS.SMS_TEMPLATE_INSPECTION_READY },
    fallback: { sms: 'Your vehicle inspection report is ready. View it here: {share_link}' },
    variables: SHARE_VARIABLES,
  },
  {
    kind: 'statusInProgress',
    settingKey: {
      sms: SETTING_KEYS.SMS_TEMPLATE_STATUS_IN_PROGRESS,
      telegram: SETTING_KEYS.TELEGRAM_TEMPLATE_STATUS_IN_PROGRESS,
    },
    fallback: {
      sms: "Work has started on your vehicle. We'll keep you updated.",
      telegram: "Work has started on your vehicle. We'll keep you updated.",
    },
    variables: STATUS_VARIABLES,
  },
  {
    kind: 'statusWaitingParts',
    settingKey: { sms: SETTING_KEYS.SMS_TEMPLATE_STATUS_WAITING_PARTS },
    fallback: {
      sms: "Your vehicle is waiting for parts. We'll notify you when work resumes.",
    },
    variables: STATUS_VARIABLES,
  },
  {
    kind: 'statusReady',
    settingKey: { sms: SETTING_KEYS.SMS_TEMPLATE_STATUS_READY },
    fallback: { sms: 'Your vehicle is ready for pickup!' },
    variables: STATUS_VARIABLES,
  },
  {
    kind: 'statusCompleted',
    settingKey: {
      sms: SETTING_KEYS.SMS_TEMPLATE_STATUS_COMPLETED,
      telegram: SETTING_KEYS.TELEGRAM_TEMPLATE_STATUS_COMPLETED,
    },
    fallback: {
      sms: 'Your service is complete. Thank you for your business!',
      telegram: 'Your service is complete. Thank you for your business!',
    },
    variables: STATUS_VARIABLES,
  },
  {
    kind: 'paymentReceived',
    settingKey: {
      sms: SETTING_KEYS.SMS_TEMPLATE_PAYMENT_RECEIVED,
      telegram: SETTING_KEYS.TELEGRAM_TEMPLATE_PAYMENT_RECEIVED,
    },
    fallback: {
      sms: 'Payment of {amount} received for invoice {invoice_number}. Thank you!',
      telegram: 'Payment of {amount} received for invoice {invoice_number}. Thank you!',
    },
    variables: [...STATUS_VARIABLES, 'amount', 'invoice_number'],
  },
]

const BY_KIND = new Map(MESSAGE_TEMPLATES.map((t) => [t.kind, t]))

/** Every setting key a channel uses, for the reads that fetch them all. */
export function settingKeysFor(channel: TemplateChannel): string[] {
  return MESSAGE_TEMPLATES.map((t) => t.settingKey[channel]).filter(
    (key): key is string => key !== undefined
  )
}

/** Default wording by setting key, for the channels that have it. */
export function defaultsFor(channel: TemplateChannel): Record<string, string> {
  const out: Record<string, string> = {}
  for (const template of MESSAGE_TEMPLATES) {
    const key = template.settingKey[channel]
    const text = template.fallback[channel]
    if (key && text) out[key] = text
  }
  return out
}

/**
 * Replace `{variable_name}` placeholders.
 *
 * An unknown placeholder is left as written. Blanking it produces a message
 * that reads as finished and is missing the only useful part of it — a link,
 * an amount — which nobody notices until a customer asks what was meant.
 */
export function interpolate(template: string, variables: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key) => (key in variables ? variables[key] : match))
}

/**
 * The wording for one message on one channel: the workshop's own if it has
 * set one, otherwise the fallback, otherwise the empty string for a channel
 * that has no template for this message.
 */
export function templateText(
  kind: MessageKind,
  channel: TemplateChannel,
  settings: Record<string, string | undefined>
): string {
  const template = BY_KIND.get(kind)
  if (!template) return ''
  const key = template.settingKey[channel]
  if (!key) return ''
  return settings[key]?.trim() || template.fallback[channel] || ''
}

/** The wording with its placeholders filled in. */
export function renderTemplate(
  kind: MessageKind,
  channel: TemplateChannel,
  settings: Record<string, string | undefined>,
  variables: Record<string, string>
): string {
  return interpolate(templateText(kind, channel, settings), variables)
}
