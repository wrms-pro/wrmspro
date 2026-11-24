import { escapeHtml } from '@/lib/escape-html'

/**
 * The emails a workshop can reword, and how a saved wording becomes the email
 * that is actually sent.
 *
 * Every send path renders through `renderEmailTemplate`: invoice, quote and
 * inspection emails, a message to a customer, the portal sign-in link and a
 * team invitation. So an edit here is the email that goes out -- there is no
 * separate preview-only copy to drift from it.
 *
 * A template is plain text with {placeholders}. Blank lines separate
 * paragraphs, single line breaks stay line breaks, and every placeholder value
 * is HTML-escaped: a customer called `<script>` is printed, not run. What is
 * not text stays automatic -- the PDF attachment, the "View online" button and
 * the branded frame -- so rewording an email cannot drop the invoice from it.
 */

export const EMAIL_TEMPLATE_KINDS = [
  'invoiceSent',
  'quoteSent',
  'inspectionSent',
  'customerMessage',
  'portalSignIn',
  'teamInvitation',
] as const

export type EmailTemplateKind = (typeof EMAIL_TEMPLATE_KINDS)[number]

export type EmailTemplateGroup = 'documents' | 'messages' | 'portal' | 'team'

type Variable = { name: string; description: string; sample: string }

export type EmailTemplateDefinition = {
  kind: EmailTemplateKind
  group: EmailTemplateGroup
  label: string
  description: string
  variables: Variable[]
  /** Placeholders the body must keep, because the email is useless without them. */
  requiredInBody: string[]
  defaultSubject: string
  defaultBody: string
}

const COMPANY: Variable = {
  name: 'companyName',
  description: 'Your workshop name',
  sample: 'QA Motors',
}
const CUSTOMER: Variable = {
  name: 'customerName',
  description: "The customer's name",
  sample: 'Sam Taylor',
}
const MESSAGE: Variable = {
  name: 'message',
  description: 'The note typed when sending (empty if none)',
  sample: 'Thanks for your business.',
}

export const EMAIL_TEMPLATES: Record<EmailTemplateKind, EmailTemplateDefinition> = {
  invoiceSent: {
    kind: 'invoiceSent',
    group: 'documents',
    label: 'Invoice sent',
    description: 'Sent with the invoice PDF attached.',
    variables: [
      { name: 'invoiceNumber', description: 'The invoice number', sample: 'INV-1042' },
      { name: 'jobTitle', description: 'The job title', sample: 'Brake pads and rotors' },
      CUSTOMER,
      COMPANY,
      MESSAGE,
    ],
    requiredInBody: [],
    defaultSubject: 'Invoice {invoiceNumber} - {jobTitle}',
    defaultBody: 'Please find your invoice attached.\n\n{message}',
  },
  quoteSent: {
    kind: 'quoteSent',
    group: 'documents',
    label: 'Quote sent',
    description: 'Sent with the quote PDF attached.',
    variables: [
      { name: 'quoteNumber', description: 'The quote number', sample: 'QT-2001' },
      { name: 'quoteTitle', description: 'The quote title', sample: 'Timing belt replacement' },
      CUSTOMER,
      COMPANY,
      MESSAGE,
    ],
    requiredInBody: [],
    defaultSubject: 'Quote {quoteNumber} - {quoteTitle}',
    defaultBody: 'Please find your quote attached.\n\n{message}',
  },
  inspectionSent: {
    kind: 'inspectionSent',
    group: 'documents',
    label: 'Inspection report sent',
    description: 'Sent with the inspection report PDF attached.',
    variables: [
      { name: 'vehicle', description: 'Year, make and model', sample: '2019 Toyota HiLux' },
      CUSTOMER,
      COMPANY,
      MESSAGE,
    ],
    requiredInBody: [],
    defaultSubject: 'Vehicle Inspection - {vehicle}',
    defaultBody: 'Please find the inspection report for your {vehicle} attached.\n\n{message}',
  },
  customerMessage: {
    kind: 'customerMessage',
    group: 'messages',
    label: 'Customer message',
    description: 'Wraps a message typed to a customer, such as a job status update.',
    variables: [
      {
        name: 'subject',
        description: 'The subject typed when sending',
        sample: 'Your vehicle is ready',
      },
      {
        name: 'message',
        description: 'The message typed when sending',
        sample: 'Your car is ready to collect.',
      },
      COMPANY,
    ],
    requiredInBody: ['message'],
    defaultSubject: '{subject}',
    defaultBody: '{message}',
  },
  portalSignIn: {
    kind: 'portalSignIn',
    group: 'portal',
    label: 'Portal sign-in',
    description: 'The one-time sign-in link a customer asks for on the portal.',
    variables: [
      CUSTOMER,
      COMPANY,
      {
        name: 'link',
        description: 'The one-time sign-in link',
        sample: 'https://example.com/portal/sign-in',
      },
    ],
    requiredInBody: ['link'],
    defaultSubject: 'Sign in to {companyName} portal',
    defaultBody:
      "Hi {customerName},\n\nUse the link below to sign in to the {companyName} customer portal:\n\n{link}\n\nThis link expires in 15 minutes. If you didn't request this, you can ignore this email.",
  },
  teamInvitation: {
    kind: 'teamInvitation',
    group: 'team',
    label: 'Team invitation',
    description: 'Invites someone to join your workshop in WRMS Pro.',
    variables: [
      COMPANY,
      { name: 'role', description: 'The role they are invited as', sample: 'Technician' },
      {
        name: 'link',
        description: 'The link to accept the invitation',
        sample: 'https://example.com/auth/sign-up?invite=…',
      },
    ],
    // The Accept button and the copy-paste URL under it are always added, so
    // the link cannot be worded out of the email.
    requiredInBody: [],
    defaultSubject: "You've been invited to join {companyName} on WRMS Pro",
    defaultBody:
      "You've been invited to join {companyName} on WRMS Pro as a {role}.\n\nClick the button below to accept. If you already have a WRMS Pro account, sign in with this email address; otherwise you can create one. You will only join the team once you accept.",
  },
}

export const SUBJECT_MAX = 200
export const BODY_MAX = 5000

export function isEmailTemplateKind(value: unknown): value is EmailTemplateKind {
  return typeof value === 'string' && (EMAIL_TEMPLATE_KINDS as readonly string[]).includes(value)
}

/** Where a workshop's wording is stored. */
export function emailTemplateKeys(kind: EmailTemplateKind) {
  return { subject: `email.template.${kind}.subject`, body: `email.template.${kind}.body` }
}

export const EMAIL_TEMPLATE_KEY_PREFIX = 'email.template.'

const PLACEHOLDER = /\{([a-zA-Z]+)\}/g

function placeholdersIn(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((match) => match[1])
}

/**
 * Why a wording cannot be saved, or null. Unknown placeholders are refused
 * rather than printed literally: `{invoiceNumbr}` in a sent invoice is a typo
 * the owner should hear about now, not from a customer.
 */
export function validateEmailTemplate(
  kind: EmailTemplateKind,
  subject: string,
  body: string
): string | null {
  const definition = EMAIL_TEMPLATES[kind]
  if (!subject.trim()) return 'The subject cannot be empty.'
  if (!body.trim()) return 'The message cannot be empty.'
  if (subject.length > SUBJECT_MAX) return `Keep the subject under ${SUBJECT_MAX} characters.`
  if (body.length > BODY_MAX)
    return `Keep the message under ${BODY_MAX.toLocaleString('en')} characters.`
  const known = new Set(definition.variables.map((v) => v.name))
  const unknown = [...new Set([...placeholdersIn(subject), ...placeholdersIn(body)])].filter(
    (name) => !known.has(name)
  )
  if (unknown.length > 0) {
    return `Unknown placeholder${unknown.length > 1 ? 's' : ''}: ${unknown.map((n) => `{${n}}`).join(', ')}.`
  }
  const missing = definition.requiredInBody.filter((name) => !placeholdersIn(body).includes(name))
  if (missing.length > 0) {
    return `The message must include ${missing.map((n) => `{${n}}`).join(' and ')}.`
  }
  return null
}

/** The stored wording for a kind, or the built-in one. */
export function resolveEmailTemplate(
  kind: EmailTemplateKind,
  stored: Record<string, string | undefined>
): { subject: string; body: string; isCustom: boolean } {
  const keys = emailTemplateKeys(kind)
  const subject = stored[keys.subject]
  const body = stored[keys.body]
  if (subject && body) return { subject, body, isCustom: true }
  const definition = EMAIL_TEMPLATES[kind]
  return { subject: definition.defaultSubject, body: definition.defaultBody, isCustom: false }
}

function fill(text: string, values: Record<string, string>, format: (v: string) => string): string {
  return text.replace(PLACEHOLDER, (whole, name: string) =>
    name in values ? format(values[name] ?? '') : whole
  )
}

/** A link placeholder renders as a clickable link rather than bare text. */
function linkHtml(url: string): string {
  const safe = escapeHtml(url)
  return `<a href="${safe}">${safe}</a>`
}

/**
 * The subject line and body HTML for one send.
 *
 * The subject is plain text (mail headers are not HTML), with line breaks
 * collapsed. The body is escaped paragraph by paragraph; paragraphs left empty
 * by an empty placeholder -- no note typed -- are dropped rather than sent as
 * blank space.
 */
export function renderEmailTemplate(
  template: { subject: string; body: string },
  values: Record<string, string>
): { subject: string; html: string } {
  const subject = fill(template.subject, values, (v) => v)
    .replace(/\s+/g, ' ')
    .trim()

  const html = template.body
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((paragraph) =>
      paragraph
        .split('\n')
        .map((line) =>
          line.replace(/\{([a-zA-Z]+)\}|([^{]+|\{)/g, (_whole, name?: string, text?: string) => {
            if (name !== undefined) {
              if (!(name in values)) return escapeHtml(`{${name}}`)
              const value = values[name] ?? ''
              return name === 'link' && value
                ? linkHtml(value)
                : escapeHtml(value).replace(/\n/g, '<br/>')
            }
            return escapeHtml(text ?? '')
          })
        )
        .join('<br/>')
        .trim()
    )
    .filter((paragraph) => paragraph.replace(/<br\/>/g, '').trim().length > 0)
    .map((paragraph) => `<p>${paragraph}</p>`)
    .join('\n')

  return { subject, html }
}

/** Sample values for a preview. */
export function sampleValues(kind: EmailTemplateKind): Record<string, string> {
  return Object.fromEntries(EMAIL_TEMPLATES[kind].variables.map((v) => [v.name, v.sample]))
}
