import type { PlanFeatures } from '@/lib/features'

/**
 * Every service WRMS Pro can talk to, and whether this workshop has it set up.
 *
 * Status is derived from the workshop's saved configuration, never asserted:
 *
 *  - connected          the credentials a send or payment needs are saved;
 *  - available          it can be set up now, on its existing settings page;
 *  - built-in           works without an account (public data), nothing to connect;
 *  - needs-credentials  WRMS Pro has no integration yet, because building one
 *                       needs a developer account or partner access nobody has
 *                       supplied (docs/integrations-blocked.md, Rule 17). Shown
 *                       so the answer to "can we connect X?" is honest;
 *  - locked             the plan does not include it.
 *
 * Nothing here returns a credential. `detail` is limited to what is safe to
 * show: a sender address, a bot name, test or live mode.
 */

export type IntegrationStatus = 'connected' | 'available' | 'built-in' | 'needs-credentials' | 'locked'

export type IntegrationCategory =
  | 'ai'
  | 'email'
  | 'messaging'
  | 'payments'
  | 'vehicle'
  | 'calendar'
  | 'video'
  | 'accounting'

export type Integration = {
  id: string
  name: string
  category: IntegrationCategory
  description: string
  status: IntegrationStatus
  detail?: string
  /** Where it is configured -- the existing settings page, not a copy of it. */
  manageHref?: string
  canDisconnect: boolean
  canTest: boolean
  /** For needs-credentials: exactly what is missing. */
  blockedReason?: string
}

export const CATEGORY_LABELS: Record<IntegrationCategory, string> = {
  ai: 'AI',
  email: 'Email',
  messaging: 'Messaging',
  payments: 'Payments',
  vehicle: 'Vehicle registry',
  calendar: 'Calendar',
  video: 'Video',
  accounting: 'Accounting',
}

type Settings = Record<string, string | undefined>

const has = (s: Settings, ...keys: string[]) => keys.every((k) => Boolean(s[k]?.trim()))

/** Credential keys per connectable integration: what "connected" requires and what disconnect removes. */
export const INTEGRATION_KEYS: Record<string, { required: string[]; owned: string[]; selector?: [string, string] }> = {
  openai: { required: ['ai.apiKey'], owned: ['ai.apiKey', 'ai.model'], selector: ['ai.provider', 'openai'] },
  anthropic: { required: ['ai.apiKey'], owned: ['ai.apiKey', 'ai.model'], selector: ['ai.provider', 'anthropic'] },
  smtp: {
    required: ['email.smtp.host', 'email.smtp.fromEmail'],
    owned: ['email.smtp.host', 'email.smtp.port', 'email.smtp.user', 'email.smtp.pass', 'email.smtp.secure', 'email.smtp.fromEmail', 'email.smtp.fromName', 'email.smtp.rejectUnauthorized', 'email.smtp.requireTls'],
    selector: ['email.provider', 'smtp'],
  },
  resend: { required: ['email.resend.apiKey', 'email.resend.fromEmail'], owned: ['email.resend.apiKey', 'email.resend.fromEmail', 'email.resend.fromName'], selector: ['email.provider', 'resend'] },
  postmark: { required: ['email.postmark.apiKey', 'email.postmark.fromEmail'], owned: ['email.postmark.apiKey', 'email.postmark.fromEmail', 'email.postmark.fromName'], selector: ['email.provider', 'postmark'] },
  mailgun: {
    required: ['email.mailgun.apiKey', 'email.mailgun.domain', 'email.mailgun.fromEmail'],
    owned: ['email.mailgun.apiKey', 'email.mailgun.domain', 'email.mailgun.region', 'email.mailgun.fromEmail', 'email.mailgun.fromName'],
    selector: ['email.provider', 'mailgun'],
  },
  sendgrid: { required: ['email.sendgrid.apiKey', 'email.sendgrid.fromEmail'], owned: ['email.sendgrid.apiKey', 'email.sendgrid.fromEmail', 'email.sendgrid.fromName'], selector: ['email.provider', 'sendgrid'] },
  ses: {
    required: ['email.ses.accessKeyId', 'email.ses.secretAccessKey', 'email.ses.region', 'email.ses.fromEmail'],
    owned: ['email.ses.accessKeyId', 'email.ses.secretAccessKey', 'email.ses.region', 'email.ses.fromEmail', 'email.ses.fromName'],
    selector: ['email.provider', 'ses'],
  },
  twilio: { required: ['sms.twilio.accountSid', 'sms.twilio.authToken'], owned: ['sms.twilio.accountSid', 'sms.twilio.authToken'], selector: ['sms.provider', 'twilio'] },
  vonage: { required: ['sms.vonage.apiKey', 'sms.vonage.apiSecret'], owned: ['sms.vonage.apiKey', 'sms.vonage.apiSecret'], selector: ['sms.provider', 'vonage'] },
  telnyx: { required: ['sms.telnyx.apiKey'], owned: ['sms.telnyx.apiKey'], selector: ['sms.provider', 'telnyx'] },
  stripe: { required: ['payment.stripe.secretKey'], owned: ['payment.stripe.secretKey', 'payment.stripe.publishableKey', 'payment.stripe.webhookSecret'] },
  paypal: { required: ['payment.paypal.clientId', 'payment.paypal.clientSecret'], owned: ['payment.paypal.clientId', 'payment.paypal.clientSecret', 'payment.paypal.useSandbox'] },
  vipps: {
    required: ['payment.vipps.clientId', 'payment.vipps.clientSecret', 'payment.vipps.subscriptionKey', 'payment.vipps.merchantSerialNumber'],
    owned: ['payment.vipps.clientId', 'payment.vipps.clientSecret', 'payment.vipps.subscriptionKey', 'payment.vipps.merchantSerialNumber', 'payment.vipps.useTestMode'],
  },
}

export const DISCONNECTABLE = new Set(Object.keys(INTEGRATION_KEYS))
export const TESTABLE = new Set(['stripe', 'paypal', 'vipps', 'smtp', 'resend', 'postmark', 'mailgun', 'sendgrid', 'ses'])

function isConnected(id: string, s: Settings): boolean {
  const keys = INTEGRATION_KEYS[id]
  if (!keys) return false
  if (keys.selector && s[keys.selector[0]] !== keys.selector[1]) return false
  return has(s, ...keys.required)
}

function enabledPaymentProviders(s: Settings): string[] {
  return (s['payment.providersEnabled'] ?? '').split(',').map((p) => p.trim()).filter(Boolean)
}

const BLOCKED = {
  oauthApp: (vendor: string) =>
    `Needs a developer app from ${vendor} (client ID and secret) and a public callback URL registered with ${vendor}. None has been supplied, so there is nothing real to connect to yet.`,
  apiAccount: (vendor: string) =>
    `Needs an API account with ${vendor}. None has been supplied, so there is nothing real to connect to yet.`,
}

export function integrationCatalog(s: Settings, features: PlanFeatures): Integration[] {
  const connectable = (
    id: string,
    name: string,
    category: IntegrationCategory,
    description: string,
    manageHref: string,
    unlocked: boolean,
    detail?: () => string | undefined
  ): Integration => {
    const connected = unlocked && isConnected(id, s)
    return {
      id,
      name,
      category,
      description,
      manageHref,
      status: !unlocked ? 'locked' : connected ? 'connected' : 'available',
      detail: connected ? detail?.() : undefined,
      canDisconnect: connected && DISCONNECTABLE.has(id),
      canTest: connected && TESTABLE.has(id),
    }
  }
  const blocked = (id: string, name: string, category: IntegrationCategory, description: string, reason: string): Integration => ({
    id,
    name,
    category,
    description,
    status: 'needs-credentials',
    blockedReason: reason,
    canDisconnect: false,
    canTest: false,
  })
  const from = (key: string) => () => (s[key] ? `Sends as ${s[key]}` : undefined)
  const payments = enabledPaymentProviders(s)
  const paymentDetail = (id: string, mode: string) => () =>
    `${mode} · ${payments.includes(id) ? 'offered on invoices' : 'not offered on invoices yet'}`

  const whatsappConnected =
    features.whatsapp &&
    s['whatsapp.enabled'] === 'true' &&
    ((s['whatsapp.provider'] === 'meta' && has(s, 'whatsapp.cred.meta.accessToken', 'whatsapp.cred.meta.phoneNumberId')) ||
      (s['whatsapp.provider'] === 'twilio' && has(s, 'whatsapp.cred.twilio.accountSid', 'whatsapp.cred.twilio.authToken')))
  const telegramConnected = features.telegram && s['telegram.enabled'] === 'true' && has(s, 'telegram.botToken')

  return [
    connectable('openai', 'OpenAI', 'ai', 'AI assistant and suggestions using OpenAI models.', '/settings/ai', features.ai, () => s['ai.model'] ? `Model ${s['ai.model']}` : undefined),
    connectable('anthropic', 'Anthropic', 'ai', 'AI assistant and suggestions using Claude models.', '/settings/ai', features.ai, () => s['ai.model'] ? `Model ${s['ai.model']}` : undefined),

    connectable('smtp', 'SMTP', 'email', 'Send email through any SMTP server.', '/settings/providers', features.smtp, from('email.smtp.fromEmail')),
    connectable('resend', 'Resend', 'email', 'Send email through Resend.', '/settings/providers', features.smtp, from('email.resend.fromEmail')),
    connectable('postmark', 'Postmark', 'email', 'Send email through Postmark.', '/settings/providers', features.smtp, from('email.postmark.fromEmail')),
    connectable('mailgun', 'Mailgun', 'email', 'Send email through Mailgun.', '/settings/providers', features.smtp, from('email.mailgun.fromEmail')),
    connectable('sendgrid', 'SendGrid', 'email', 'Send email through SendGrid.', '/settings/providers', features.smtp, from('email.sendgrid.fromEmail')),
    connectable('ses', 'Amazon SES', 'email', 'Send email through Amazon Simple Email Service.', '/settings/providers', features.smtp, from('email.ses.fromEmail')),

    connectable('twilio', 'Twilio SMS', 'messaging', 'Text customers through Twilio.', '/settings/providers', features.sms, () => s['sms.phoneNumber'] ? `From ${s['sms.phoneNumber']}` : undefined),
    connectable('vonage', 'Vonage SMS', 'messaging', 'Text customers through Vonage.', '/settings/providers', features.sms, () => s['sms.phoneNumber'] ? `From ${s['sms.phoneNumber']}` : undefined),
    connectable('telnyx', 'Telnyx SMS', 'messaging', 'Text customers through Telnyx.', '/settings/providers', features.sms, () => s['sms.phoneNumber'] ? `From ${s['sms.phoneNumber']}` : undefined),
    {
      id: 'whatsapp',
      name: 'WhatsApp',
      category: 'messaging',
      description: 'Message customers on WhatsApp, via Meta (WhatsApp Business) or Twilio.',
      manageHref: '/settings/providers',
      status: !features.whatsapp ? 'locked' : whatsappConnected ? 'connected' : 'available',
      detail: whatsappConnected ? `Through ${s['whatsapp.provider'] === 'meta' ? 'Meta (WhatsApp Business)' : 'Twilio'}` : undefined,
      canDisconnect: false,
      canTest: false,
    },
    {
      id: 'telegram',
      name: 'Telegram',
      category: 'messaging',
      description: 'Message customers through your own Telegram bot.',
      manageHref: '/settings/providers',
      status: !features.telegram ? 'locked' : telegramConnected ? 'connected' : 'available',
      detail: telegramConnected && s['telegram.botUsername'] ? `@${s['telegram.botUsername']}` : undefined,
      canDisconnect: false,
      canTest: false,
    },

    connectable('stripe', 'Stripe', 'payments', 'Card payments on invoices.', '/settings/payment', features.payments, paymentDetail('stripe', (s['payment.stripe.secretKey'] ?? '').startsWith('sk_live_') ? 'Live mode' : 'Test mode')),
    connectable('paypal', 'PayPal', 'payments', 'PayPal payments on invoices.', '/settings/payment', features.payments, paymentDetail('paypal', s['payment.paypal.useSandbox'] === 'true' ? 'Sandbox' : 'Live')),
    connectable('vipps', 'Vipps MobilePay', 'payments', 'Vipps MobilePay payments on invoices.', '/settings/payment', features.payments, paymentDetail('vipps', s['payment.vipps.useTestMode'] === 'true' ? 'Test mode' : 'Live')),

    {
      id: 'nhtsa',
      name: 'NHTSA vPIC',
      category: 'vehicle',
      description: 'Decode a VIN into make, model and year (US public data, all regions’ VINs).',
      status: 'built-in',
      detail: 'No account needed',
      canDisconnect: false,
      canTest: false,
    },
    {
      id: 'rdw',
      name: 'RDW Open Data',
      category: 'vehicle',
      description: 'Look up a Dutch number plate (public data).',
      status: 'built-in',
      detail: 'No account needed',
      canDisconnect: false,
      canTest: false,
    },
    blocked('vegvesen', 'Statens vegvesen', 'vehicle', 'Norwegian vehicle register lookup by plate.', BLOCKED.apiAccount('Statens vegvesen')),
    blocked('regcheck', 'RegCheck', 'vehicle', 'Plate lookup across several countries.', BLOCKED.apiAccount('RegCheck')),
    blocked('openapi-automotive', 'OpenAPI Automotive', 'vehicle', 'Vehicle data lookup.', BLOCKED.apiAccount('OpenAPI')),

    blocked('google-calendar', 'Google Calendar', 'calendar', 'Sync bookings with Google Calendar.', BLOCKED.oauthApp('Google Cloud')),
    blocked('microsoft-365', 'Microsoft 365 Calendar', 'calendar', 'Sync bookings with Outlook / Microsoft 365.', BLOCKED.oauthApp('Microsoft Entra')),
    blocked('zoom', 'Zoom', 'video', 'Create video calls for customer consultations.', BLOCKED.oauthApp('Zoom')),
    blocked('quickbooks', 'QuickBooks Online', 'accounting', 'Push invoices and payments to QuickBooks.', BLOCKED.oauthApp('Intuit')),
  ]
}
