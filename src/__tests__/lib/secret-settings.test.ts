/**
 * Stored credentials never reach the browser, and a form saved without
 * retyping one keeps it.
 *
 * The settings getters used to return every value verbatim to pages that pass
 * them to client components, so the Stripe secret key, SMTP password and SMS
 * auth tokens were in the page payload for any member who could view settings.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn(), logAuditAfterResponse: vi.fn() }))
vi.mock('@/lib/db', () => ({
  db: {
    user: { findUnique: vi.fn() },
    appSetting: { findMany: vi.fn(), findFirst: vi.fn(), upsert: vi.fn() },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import {
  isSecretSetting,
  maskSecretSettings,
  SECRET_MASK,
  withoutUntouchedSecrets,
} from '@/lib/secret-settings'
import { getSettings, setSettings } from '@/features/settings/Actions/settingsActions'
import { getEmailSettings, setEmailSettings } from '@/features/email/Actions/emailSettingsActions'
import { getSmsSettings } from '@/features/sms/Actions/smsSettingsActions'

const STORED = {
  'payment.stripe.secretKey': 'sk_live_real',
  'payment.stripe.publishableKey': 'pk_live_public',
  'payment.stripe.webhookSecret': 'whsec_real',
  'payment.paypal.clientSecret': 'paypal-secret',
  'payment.vipps.clientSecret': 'vipps-secret',
  'payment.vipps.subscriptionKey': 'vipps-sub',
  'email.smtp.pass': 'hunter2',
  'email.resend.apiKey': 're_real',
  'email.ses.secretAccessKey': 'aws-secret',
  'email.ses.accessKeyId': 'AKIAPUBLICID',
  'sms.twilio.authToken': 'twilio-token',
  'sms.webhookSecret': 'shown-in-webhook-url',
  'telegram.botToken': '123:abc',
  'whatsapp.cred.meta.accessToken': 'meta-token',
  'ai.apiKey': 'sk-ant-real',
  'workshop.name': 'QA Motors',
}

describe('which settings are secrets', () => {
  it('masks credentials and leaves ordinary settings and public identifiers alone', () => {
    const masked = maskSecretSettings(STORED)
    for (const key of [
      'payment.stripe.secretKey',
      'payment.stripe.webhookSecret',
      'payment.paypal.clientSecret',
      'payment.vipps.clientSecret',
      'payment.vipps.subscriptionKey',
      'email.smtp.pass',
      'email.resend.apiKey',
      'email.ses.secretAccessKey',
      'sms.twilio.authToken',
      'telegram.botToken',
      'whatsapp.cred.meta.accessToken',
      'ai.apiKey',
    ]) {
      expect(masked[key as keyof typeof masked], key).toBe(SECRET_MASK)
    }
    expect(masked['payment.stripe.publishableKey']).toBe('pk_live_public')
    expect(masked['email.ses.accessKeyId']).toBe('AKIAPUBLICID')
    expect(masked['workshop.name']).toBe('QA Motors')
  })

  it('keeps the webhook secrets that are part of a URL the owner copies', () => {
    expect(isSecretSetting('sms.webhookSecret')).toBe(false)
    expect(isSecretSetting('telegram.webhookSecret')).toBe(false)
  })

  it('does not invent a mask for a secret that was never set', () => {
    expect(maskSecretSettings({ 'payment.stripe.secretKey': '' })['payment.stripe.secretKey']).toBe(
      ''
    )
  })

  it('drops a secret sent back untouched, keeps a retyped one and everything else', () => {
    expect(
      withoutUntouchedSecrets({
        'payment.stripe.secretKey': SECRET_MASK,
        'payment.paypal.clientSecret': `${SECRET_MASK}pasted`,
        'email.resend.apiKey': 're_new',
        'workshop.name': 'Renamed',
      })
    ).toEqual({ 'email.resend.apiKey': 're_new', 'workshop.name': 'Renamed' })
  })
})

describe('the settings actions', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
    vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
      fn(db)) as never)
    vi.mocked(getCachedSession).mockResolvedValue({ user: { id: 'u1' } } as never)
    vi.mocked(getCachedMembership).mockResolvedValue({
      organizationId: 'org-a',
      role: 'owner',
      roleId: null,
      customRole: null,
    } as never)
    vi.mocked(db.user.findUnique).mockResolvedValue({ isSuperAdmin: false } as never)
    vi.mocked(db.appSetting.findMany).mockResolvedValue(
      Object.entries(STORED).map(([key, value]) => ({ key, value })) as never
    )
  })

  it('never return a stored credential', async () => {
    for (const result of [await getSettings(), await getEmailSettings(), await getSmsSettings()]) {
      const payload = JSON.stringify(result.data)
      for (const secret of [
        'sk_live_real',
        'whsec_real',
        'hunter2',
        're_real',
        'twilio-token',
        'paypal-secret',
        'vipps-secret',
        'aws-secret',
        'sk-ant-real',
        '123:abc',
      ]) {
        expect(payload, secret).not.toContain(secret)
      }
    }
  })

  it('keep a stored credential when the form is saved without retyping it', async () => {
    await setSettings({ 'payment.stripe.secretKey': SECRET_MASK, 'payment.termsOfSale': 'Net 7' })
    await setEmailSettings({
      'email.smtp.pass': SECRET_MASK,
      'email.smtp.host': 'smtp.example.com',
    })
    const written = vi
      .mocked(db.appSetting.upsert)
      .mock.calls.map(
        (c) =>
          (c[0] as { where: { organizationId_key: { key: string } } }).where.organizationId_key.key
      )
    expect(written).toEqual(['payment.termsOfSale', 'email.smtp.host'])
  })
})

describe('platform (admin) settings', () => {
  it('treats every platform email credential as a secret, and nothing else', async () => {
    const { SYSTEM_SETTING_KEYS } = await import('@/features/admin/Schema/systemSettingsSchema')
    const { isSecretSetting } = await import('@/lib/secret-settings')
    const secrets = Object.values(SYSTEM_SETTING_KEYS).filter(isSecretSetting).sort()
    expect(secrets).toEqual(
      [
        'mailgun.apiKey',
        'postmark.apiKey',
        'resend.apiKey',
        'sendgrid.apiKey',
        'ses.secretAccessKey',
        'smtp.pass',
      ].sort()
    )
  })
})
