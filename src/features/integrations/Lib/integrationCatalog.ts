import type { PlanFeatures } from '@/lib/features'

/**
 * Every service WRMS Pro can talk to, and whether this workshop has it set up.
 *
 * Status is derived from the workshop's saved configuration, never asserted:
 *
 *  - connected          the credentials a send or payment needs are saved;
 *  - available          it can be set up now, on its settings page;
 *  - built-in           works without an account (public open data), nothing to connect;
 *  - locked             the plan does not include it.
 *
 * Nothing here returns a credential. `detail` is limited to what is safe to
 * show: a sender address, a bot name, test or live mode.
 */

export type IntegrationStatus =
  | 'connected'
  | 'available'
  | 'built-in'
  | 'needs-credentials'
  | 'locked'

export type IntegrationCategory =
  | 'ai'
  | 'calendar'
  | 'video'
  | 'accounting'
  | 'messaging'
  | 'payments'
  | 'vehicle'
  | 'repair-data'
  | 'storage'

export type Integration = {
  id: string
  name: string
  category: IntegrationCategory
  description: string
  status: IntegrationStatus
  detail?: string
  /** Where it is configured -- its settings page. */
  manageHref?: string
  /** Documentation link ("Read more ->"). */
  docsHref?: string
  canDisconnect: boolean
  canTest: boolean
  /** For needs-credentials: exactly what is missing. */
  blockedReason?: string
  /** Short labels for what it does, shown as tags on its card. */
  capabilities: string[]
}

export const CATEGORY_LABELS: Record<IntegrationCategory, string> = {
  ai: 'AI',
  calendar: 'Calendar',
  video: 'Video calls',
  accounting: 'Accounting',
  messaging: 'Messaging',
  payments: 'Payments',
  storage: 'Files & Backup',
  vehicle: 'Vehicle registry',
  'repair-data': 'Repair data',
}

/** The order of the category filters on the Apps & API page. */
export const CATEGORY_ORDER: IntegrationCategory[] = [
  'ai',
  'calendar',
  'video',
  'accounting',
  'messaging',
  'payments',
  'storage',
  'vehicle',
  'repair-data',
]

type Settings = Record<string, string | undefined>

const has = (s: Settings, ...keys: string[]) => keys.every((k) => Boolean(s[k]?.trim()))

/** Credential keys per connectable integration: what "connected" requires and what disconnect removes. */
export const INTEGRATION_KEYS: Record<
  string,
  { required: string[]; owned: string[]; selector?: [string, string] }
> = {
  openai: {
    required: ['ai.apiKey'],
    owned: ['ai.apiKey', 'ai.model'],
    selector: ['ai.provider', 'openai'],
  },
  anthropic: {
    required: ['ai.apiKey'],
    owned: ['ai.apiKey', 'ai.model'],
    selector: ['ai.provider', 'anthropic'],
  },
  smtp: {
    required: ['email.smtp.host', 'email.smtp.fromEmail'],
    owned: [
      'email.smtp.host',
      'email.smtp.port',
      'email.smtp.user',
      'email.smtp.pass',
      'email.smtp.secure',
      'email.smtp.fromEmail',
      'email.smtp.fromName',
      'email.smtp.rejectUnauthorized',
      'email.smtp.requireTls',
    ],
    selector: ['email.provider', 'smtp'],
  },
  resend: {
    required: ['email.resend.apiKey', 'email.resend.fromEmail'],
    owned: ['email.resend.apiKey', 'email.resend.fromEmail', 'email.resend.fromName'],
    selector: ['email.provider', 'resend'],
  },
  postmark: {
    required: ['email.postmark.apiKey', 'email.postmark.fromEmail'],
    owned: ['email.postmark.apiKey', 'email.postmark.fromEmail', 'email.postmark.fromName'],
    selector: ['email.provider', 'postmark'],
  },
  mailgun: {
    required: ['email.mailgun.apiKey', 'email.mailgun.domain', 'email.mailgun.fromEmail'],
    owned: [
      'email.mailgun.apiKey',
      'email.mailgun.domain',
      'email.mailgun.region',
      'email.mailgun.fromEmail',
      'email.mailgun.fromName',
    ],
    selector: ['email.provider', 'mailgun'],
  },
  sendgrid: {
    required: ['email.sendgrid.apiKey', 'email.sendgrid.fromEmail'],
    owned: ['email.sendgrid.apiKey', 'email.sendgrid.fromEmail', 'email.sendgrid.fromName'],
    selector: ['email.provider', 'sendgrid'],
  },
  ses: {
    required: [
      'email.ses.accessKeyId',
      'email.ses.secretAccessKey',
      'email.ses.region',
      'email.ses.fromEmail',
    ],
    owned: [
      'email.ses.accessKeyId',
      'email.ses.secretAccessKey',
      'email.ses.region',
      'email.ses.fromEmail',
      'email.ses.fromName',
    ],
    selector: ['email.provider', 'ses'],
  },
  twilio: {
    required: ['sms.twilio.accountSid', 'sms.twilio.authToken'],
    owned: ['sms.twilio.accountSid', 'sms.twilio.authToken'],
    selector: ['sms.provider', 'twilio'],
  },
  vonage: {
    required: ['sms.vonage.apiKey', 'sms.vonage.apiSecret'],
    owned: ['sms.vonage.apiKey', 'sms.vonage.apiSecret'],
    selector: ['sms.provider', 'vonage'],
  },
  telnyx: {
    required: ['sms.telnyx.apiKey'],
    owned: ['sms.telnyx.apiKey'],
    selector: ['sms.provider', 'telnyx'],
  },
  stripe: {
    required: ['payment.stripe.secretKey'],
    owned: [
      'payment.stripe.secretKey',
      'payment.stripe.publishableKey',
      'payment.stripe.webhookSecret',
    ],
  },
  paypal: {
    required: ['payment.paypal.clientId', 'payment.paypal.clientSecret'],
    owned: ['payment.paypal.clientId', 'payment.paypal.clientSecret', 'payment.paypal.useSandbox'],
  },
  vipps: {
    required: [
      'payment.vipps.clientId',
      'payment.vipps.clientSecret',
      'payment.vipps.subscriptionKey',
      'payment.vipps.merchantSerialNumber',
    ],
    owned: [
      'payment.vipps.clientId',
      'payment.vipps.clientSecret',
      'payment.vipps.subscriptionKey',
      'payment.vipps.merchantSerialNumber',
      'payment.vipps.useTestMode',
    ],
  },
  regcheck: {
    required: ['vehicle.regcheck.username'],
    owned: ['vehicle.regcheck.username', 'vehicle.regcheck.country', 'vehicle.regcheck.state'],
  },
  vegvesen: {
    required: ['vehicle.vegvesen.apiKey'],
    owned: ['vehicle.vegvesen.apiKey'],
  },
  'openapi-automotive': {
    required: ['vehicle.openapi.token'],
    owned: ['vehicle.openapi.token', 'vehicle.openapi.country'],
  },
  'google-calendar': {
    required: ['calendar.google.accessToken'],
    owned: [
      'calendar.google.clientId',
      'calendar.google.clientSecret',
      'calendar.google.accessToken',
      'calendar.google.refreshToken',
      'calendar.google.expiresAt',
      'calendar.google.calendarId',
      'calendar.google.calendarName',
    ],
  },
  'microsoft-365': {
    required: ['calendar.microsoft.accessToken'],
    owned: [
      'calendar.microsoft.clientId',
      'calendar.microsoft.clientSecret',
      'calendar.microsoft.accessToken',
      'calendar.microsoft.refreshToken',
      'calendar.microsoft.expiresAt',
      'calendar.microsoft.calendarId',
      'calendar.microsoft.calendarName',
    ],
  },
  zoom: {
    required: ['video.zoom.accessToken'],
    owned: [
      'video.zoom.clientId',
      'video.zoom.clientSecret',
      'video.zoom.accessToken',
      'video.zoom.refreshToken',
      'video.zoom.expiresAt',
    ],
  },
  quickbooks: {
    required: ['accounting.quickbooks.accessToken', 'accounting.quickbooks.realmId'],
    owned: [
      'accounting.quickbooks.clientId',
      'accounting.quickbooks.clientSecret',
      'accounting.quickbooks.realmId',
      'accounting.quickbooks.accessToken',
      'accounting.quickbooks.refreshToken',
      'accounting.quickbooks.expiresAt',
      'accounting.quickbooks.useSandbox',
    ],
  },
  xero: {
    required: ['accounting.xero.accessToken', 'accounting.xero.tenantId'],
    owned: [
      'accounting.xero.clientId',
      'accounting.xero.clientSecret',
      'accounting.xero.tenantId',
      'accounting.xero.tenantName',
      'accounting.xero.accessToken',
      'accounting.xero.refreshToken',
      'accounting.xero.expiresAt',
      'accounting.xero.salesAccountId',
    ],
  },
  zoho: {
    required: ['accounting.zoho.accessToken', 'accounting.zoho.organizationId'],
    owned: [
      'accounting.zoho.clientId',
      'accounting.zoho.clientSecret',
      'accounting.zoho.organizationId',
      'accounting.zoho.accessToken',
      'accounting.zoho.refreshToken',
      'accounting.zoho.expiresAt',
    ],
  },
  'ai-custom': {
    required: ['ai.custom.endpointUrl'],
    owned: ['ai.custom.endpointUrl', 'ai.custom.apiKey', 'ai.custom.modelName'],
    selector: ['ai.provider', 'custom'],
  },
  whisper: {
    required: ['ai.whisper.apiKey'],
    owned: ['ai.whisper.apiKey', 'ai.whisper.endpointUrl', 'ai.whisper.model'],
  },
  s3: {
    required: ['storage.s3.bucket', 'storage.s3.accessKeyId', 'storage.s3.secretAccessKey'],
    owned: [
      'storage.s3.bucket',
      'storage.s3.region',
      'storage.s3.endpoint',
      'storage.s3.accessKeyId',
      'storage.s3.secretAccessKey',
    ],
  },
  'local-folder': {
    required: ['storage.local.path'],
    owned: ['storage.local.path'],
  },
  checkcardetails: {
    required: ['vehicle.checkcardetails.apiKey'],
    owned: ['vehicle.checkcardetails.apiKey'],
  },
  openlaborproject: {
    required: ['repair.openlabor.apiKey'],
    owned: ['repair.openlabor.apiKey', 'repair.openlabor.baseUrl'],
  },
}

export const DISCONNECTABLE = new Set(Object.keys(INTEGRATION_KEYS))
export const TESTABLE = new Set([
  'openai',
  'anthropic',
  'stripe',
  'paypal',
  'vipps',
  'smtp',
  'resend',
  'postmark',
  'mailgun',
  'sendgrid',
  'ses',
  'regcheck',
  'vegvesen',
  'openapi-automotive',
  'checkcardetails',
  'openlaborproject',
  'google-calendar',
  'microsoft-365',
  'zoom',
  'quickbooks',
  'xero',
  'zoho',
  'ai-custom',
  'whisper',
  's3',
])

function isConnected(id: string, s: Settings): boolean {
  const keys = INTEGRATION_KEYS[id]
  if (!keys) return false
  if (keys.selector && s[keys.selector[0]] !== keys.selector[1]) return false
  return has(s, ...keys.required)
}

function enabledPaymentProviders(s: Settings): string[] {
  return (s['payment.providersEnabled'] ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
}

export function integrationCatalog(s: Settings, features: PlanFeatures): Integration[] {
  const connectable = (
    id: string,
    name: string,
    category: IntegrationCategory,
    description: string,
    manageHref: string,
    unlocked: boolean,
    capabilities: string[],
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
      capabilities,
    }
  }

  const from = (key: string) => () => (s[key] ? `Sends as ${s[key]}` : undefined)
  const payments = enabledPaymentProviders(s)
  const paymentDetail = (id: string, mode: string) => () =>
    `${mode} · ${payments.includes(id) ? 'offered on invoices' : 'not offered on invoices yet'}`

  const whatsappConnected =
    features.whatsapp &&
    s['whatsapp.enabled'] === 'true' &&
    ((s['whatsapp.provider'] === 'meta' &&
      has(s, 'whatsapp.cred.meta.accessToken', 'whatsapp.cred.meta.phoneNumberId')) ||
      (s['whatsapp.provider'] === 'twilio' &&
        has(s, 'whatsapp.cred.twilio.accountSid', 'whatsapp.cred.twilio.authToken')))
  const telegramConnected =
    features.telegram && s['telegram.enabled'] === 'true' && has(s, 'telegram.botToken')

  const EMAIL = ['Outgoing email']
  const SMS = ['Text messages out', 'Customer replies in']
  const PAY = ['Paid from the invoice link', 'Recorded automatically']
  const sendsFrom = () => (s['sms.phoneNumber'] ? `From ${s['sms.phoneNumber']}` : undefined)
  const aiModel = () => (s['ai.model'] ? `Model ${s['ai.model']}` : undefined)

  const items: Integration[] = [
    connectable(
      'openai',
      'OpenAI',
      'ai',
      "Draft job write-ups, summarise a vehicle's history, read scanned documents and run the assistant with your own OpenAI account. Usage is billed to that account and you pick the model.",
      '/settings/ai',
      features.ai,
      ['Job write-ups', 'History summaries', 'Document reading'],
      aiModel
    ),
    connectable(
      'anthropic',
      'Anthropic',
      'ai',
      'The same AI features powered by Claude, through your own Anthropic account. Usage is billed to that account and you pick the model.',
      '/settings/ai',
      features.ai,
      ['Job write-ups', 'History summaries', 'Document reading'],
      aiModel
    ),

    connectable(
      'smtp',
      'SMTP',
      'messaging',
      'Send invoices, quotes and reminders from your own mail server instead of the shared WRMS Pro sender.',
      '/settings/providers',
      features.smtp,
      EMAIL,
      from('email.smtp.fromEmail')
    ),
    connectable(
      'resend',
      'Resend',
      'messaging',
      'Send invoices, quotes and reminders through your Resend account.',
      '/settings/providers',
      features.smtp,
      EMAIL,
      from('email.resend.fromEmail')
    ),
    connectable(
      'postmark',
      'Postmark',
      'messaging',
      'Send invoices, quotes and reminders through your Postmark account.',
      '/settings/providers',
      features.smtp,
      EMAIL,
      from('email.postmark.fromEmail')
    ),
    connectable(
      'mailgun',
      'Mailgun',
      'messaging',
      'Send invoices, quotes and reminders through your Mailgun account.',
      '/settings/providers',
      features.smtp,
      EMAIL,
      from('email.mailgun.fromEmail')
    ),
    connectable(
      'sendgrid',
      'SendGrid',
      'messaging',
      'Send invoices, quotes and reminders through your SendGrid account.',
      '/settings/providers',
      features.smtp,
      EMAIL,
      from('email.sendgrid.fromEmail')
    ),
    connectable(
      'ses',
      'Amazon SES',
      'messaging',
      'Send invoices, quotes and reminders through your own Amazon SES account.',
      '/settings/providers',
      features.smtp,
      EMAIL,
      from('email.ses.fromEmail')
    ),

    connectable(
      'twilio',
      'Twilio',
      'messaging',
      'Text job updates and reminders to customers from your Twilio number, and read their replies in Messages.',
      '/settings/providers',
      features.sms,
      SMS,
      sendsFrom
    ),
    connectable(
      'vonage',
      'Vonage',
      'messaging',
      'Text job updates and reminders to customers from your Vonage number, and read their replies in Messages.',
      '/settings/providers',
      features.sms,
      SMS,
      sendsFrom
    ),
    connectable(
      'telnyx',
      'Telnyx',
      'messaging',
      'Text job updates and reminders to customers from your Telnyx number, and read their replies in Messages.',
      '/settings/providers',
      features.sms,
      SMS,
      sendsFrom
    ),
    {
      id: 'whatsapp',
      name: 'WhatsApp',
      category: 'messaging',
      description:
        'Chat with customers on WhatsApp through Meta WhatsApp Business or a Twilio number, with replies in Messages.',
      manageHref: '/settings/providers',
      status: !features.whatsapp ? 'locked' : whatsappConnected ? 'connected' : 'available',
      detail: whatsappConnected
        ? `Through ${s['whatsapp.provider'] === 'meta' ? 'Meta (WhatsApp Business)' : 'Twilio'}`
        : undefined,
      canDisconnect: false,
      canTest: false,
      capabilities: ['WhatsApp messages out', 'Customer replies in'],
    },
    {
      id: 'telegram',
      name: 'Telegram',
      category: 'messaging',
      description: 'Send job updates through your own Telegram bot and receive customer replies.',
      manageHref: '/settings/providers',
      status: !features.telegram ? 'locked' : telegramConnected ? 'connected' : 'available',
      detail:
        telegramConnected && s['telegram.botUsername']
          ? `@${s['telegram.botUsername']}`
          : undefined,
      canDisconnect: false,
      canTest: false,
      capabilities: ['Telegram messages out', 'Customer replies in'],
    },

    connectable(
      'stripe',
      'Stripe',
      'payments',
      'Customers pay invoices by card from the invoice link, into your own Stripe account. The payment is recorded against the invoice automatically.',
      '/settings/payment',
      features.payments,
      PAY,
      paymentDetail(
        'stripe',
        (s['payment.stripe.secretKey'] ?? '').startsWith('sk_live_') ? 'Live mode' : 'Test mode'
      )
    ),
    connectable(
      'paypal',
      'PayPal',
      'payments',
      'Customers pay invoices with PayPal or a card from the invoice link, through your own PayPal account.',
      '/settings/payment',
      features.payments,
      PAY,
      paymentDetail('paypal', s['payment.paypal.useSandbox'] === 'true' ? 'Sandbox' : 'Live')
    ),
    connectable(
      'vipps',
      'Vipps MobilePay',
      'payments',
      'Customers pay invoices in the Vipps MobilePay app from the invoice link.',
      '/settings/payment',
      features.payments,
      PAY,
      paymentDetail('vipps', s['payment.vipps.useTestMode'] === 'true' ? 'Test mode' : 'Live')
    ),

    {
      id: 'nhtsa',
      name: 'NHTSA (USA)',
      category: 'vehicle',
      description:
        "Decode a VIN into make, model, year and engine details from the US government's free vehicle database. Works on the vehicle form, no account needed.",
      status: 'built-in',
      detail: 'No account needed',
      canDisconnect: false,
      canTest: false,
      capabilities: ['VIN decoding'],
    },
    {
      id: 'rdw',
      name: 'RDW Open Data',
      category: 'vehicle',
      description:
        "Fill in a vehicle from its Dutch number plate using the RDW's free public register. Works on the vehicle form, no account needed.",
      status: 'built-in',
      detail: 'No account needed',
      canDisconnect: false,
      canTest: false,
      capabilities: ['Plate lookup'],
    },
    connectable(
      'regcheck',
      'RegCheck',
      'vehicle',
      'Fill in a vehicle from its Australian, New Zealand, UK or US plate through a RegCheck account.',
      '/settings/integrations/regcheck',
      features.api,
      ['Plate lookup', 'Australian VIN & rego'],
      () =>
        s['vehicle.regcheck.username']
          ? `Account ${s['vehicle.regcheck.username']} (${s['vehicle.regcheck.country'] || 'AU'})`
          : undefined
    ),
    connectable(
      'vegvesen',
      'Statens vegvesen (Norway)',
      'vehicle',
      'Norwegian plate registry (Statens vegvesen). Not applicable to Australian rego plates; provided for Norwegian/EU fleets only.',
      '/settings/integrations/vegvesen',
      features.api,
      ['Norwegian plate lookup', 'Technical vehicle data'],
      () => (s['vehicle.vegvesen.apiKey'] ? 'Statens vegvesen API key active' : undefined)
    ),
    connectable(
      'openapi-automotive',
      'OpenAPI Automotive (EU)',
      'vehicle',
      'Fill in a vehicle from a European plate (France, Italy, Spain, Portugal, UK). Not available for Australian plates.',
      '/settings/integrations/openapi-automotive',
      features.api,
      ['European plate lookup', 'Technical vehicle data'],
      () =>
        s['vehicle.openapi.token']
          ? `Connected (${s['vehicle.openapi.country'] || 'GB'})`
          : undefined
    ),
    connectable(
      'checkcardetails',
      'Check Car Details',
      'vehicle',
      'Vehicle MOT, valuation and specification lookups via Check Car Details (UK/international VIN/plate database).',
      '/settings/integrations/checkcardetails',
      features.api,
      ['Specification lookup', 'MOT history'],
      () => (s['vehicle.checkcardetails.apiKey'] ? 'Check Car Details API key active' : undefined)
    ),
    connectable(
      'openlaborproject',
      'Open Labor Project',
      'repair-data',
      'Standardised labour time and fluid specifications lookup. Coverage focuses primarily on North American models; check suitability for Australian-market vehicles.',
      '/settings/integrations/openlaborproject',
      features.api,
      ['Labour times', 'Fluid capacities', 'US-market coverage caveat'],
      () => (s['repair.openlabor.apiKey'] ? 'Open Labor Project active' : undefined)
    ),

    connectable(
      'google-calendar',
      'Google Calendar',
      'calendar',
      "Show booked work orders on a Google Calendar and keep technicians' busy time in step.",
      '/settings/integrations/google-calendar',
      features.api,
      ['Work orders to calendar', 'Busy time from calendar', 'Google Meet links'],
      () =>
        s['calendar.google.calendarName']
          ? `Syncing with ${s['calendar.google.calendarName']}`
          : 'Connected to Google'
    ),
    connectable(
      'microsoft-365',
      'Microsoft 365 Calendar',
      'calendar',
      "Show booked work orders on an Outlook calendar and keep technicians' busy time in step.",
      '/settings/integrations/microsoft-365',
      features.api,
      ['Work orders to calendar', 'Busy time from calendar', 'Teams video links'],
      () =>
        s['calendar.microsoft.calendarName']
          ? `Syncing with ${s['calendar.microsoft.calendarName']}`
          : 'Connected to Outlook'
    ),
    connectable(
      'zoom',
      'Zoom',
      'video',
      'Add a Zoom meeting link to a booking, for remote diagnosis or talking a customer through findings.',
      '/settings/integrations/zoom',
      features.api,
      ['Video call links', 'Customer join URL', 'Host security'],
      () => 'Zoom meetings active'
    ),
    connectable(
      'quickbooks',
      'QuickBooks Online',
      'accounting',
      'Send issued invoices, customers and payments to QuickBooks Online with 10% Australian GST and integer-cent precision.',
      '/settings/integrations/quickbooks',
      features.api,
      ['Invoices to the ledger', 'Payments to the ledger', '10% Australian GST'],
      () =>
        s['accounting.quickbooks.useSandbox'] === 'true'
          ? 'Connected (Sandbox)'
          : 'Connected (Live)'
    ),
    connectable(
      'xero',
      'Xero',
      'accounting',
      'Two-way sync for invoices, customers, and payments in Australian Dollars (AUD) with 10% GST tax rate mapping.',
      '/settings/integrations/xero',
      features.api,
      ['Invoices to Xero', 'Payments to Xero', '10% Australian GST', 'Two-way customer sync'],
      () =>
        s['accounting.xero.tenantName']
          ? `Syncing with ${s['accounting.xero.tenantName']}`
          : 'Connected to Xero'
    ),
    connectable(
      'zoho',
      'Zoho Books',
      'accounting',
      'Sync invoices, contacts, and payments to Zoho Books Australia edition with 10% Australian GST.',
      '/settings/integrations/zoho',
      features.api,
      ['Invoices to Zoho Books', 'Contacts sync', '10% Australian GST'],
      () => 'Connected to Zoho Books'
    ),
    connectable(
      'ai-custom',
      'Custom AI Endpoint',
      'ai',
      'Connect to self-hosted or private LLMs (Ollama, vLLM, LM Studio, Azure OpenAI) using the OpenAI-compatible completions API.',
      '/settings/ai',
      features.ai,
      ['Self-hosted LLMs', 'Local inference', 'Custom endpoint'],
      () => (s['ai.custom.modelName'] ? `Model ${s['ai.custom.modelName']}` : 'Custom LLM active')
    ),
    connectable(
      'whisper',
      'Whisper Dictation',
      'ai',
      'Transcribe technician voice notes and inspection findings into clean text using Whisper audio speech-to-text.',
      '/settings/ai',
      features.ai,
      ['Voice notes to text', 'Hands-free technician dictation'],
      () => 'Whisper speech-to-text active'
    ),
    connectable(
      's3',
      'Amazon S3 / Cloudflare R2',
      'storage',
      'Store encrypted automated database backups in your own AWS S3 (ap-southeast-2) or Cloudflare R2 bucket.',
      '/settings/integrations/s3',
      true,
      ['Offsite S3 backups', 'Encrypted retention', 'Restoration rehearsal'],
      () => (s['storage.s3.bucket'] ? `Bucket ${s['storage.s3.bucket']}` : 'S3 bucket connected')
    ),
    connectable(
      'local-folder',
      'Local Backup Folder',
      'storage',
      'Write encrypted backup archives to a local host directory. Available for self-hosted WRMS Pro deployments only.',
      '/settings/integrations/local-folder',
      true,
      ['Self-hosted backups', 'Local disk archive'],
      () => (s['storage.local.path'] ? `Path ${s['storage.local.path']}` : undefined)
    ),
  ]
  return items.map((item) => ({
    ...item,
    docsHref:
      item.docsHref ??
      (item.id === 'xero'
        ? '/docs/administration/xero-integration'
        : item.id === 'paypal'
          ? '/docs/administration/paypal-integration'
          : item.category === 'ai'
            ? '/docs/administration/ai-assistant'
            : item.category === 'storage'
              ? '/docs/administration/backup-destinations'
              : '/docs/administration/integrations'),
  }))
}
