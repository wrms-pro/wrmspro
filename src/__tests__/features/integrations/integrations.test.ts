/**
 * Settings -> Integrations reports real state and nothing else.
 *
 *  - "Connected" only when the credentials a send or payment needs are saved,
 *    and for the provider actually selected;
 *  - services with no real integration are never shown as connectable;
 *  - no credential ever appears in what the page receives;
 *  - disconnect removes only that provider's keys, and takes a payment
 *    provider off invoices;
 *  - a payment test asks the provider, and reports failure plainly.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/cached-session', () => ({ getCachedSession: vi.fn(), getCachedMembership: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn(), logAuditAfterResponse: vi.fn() }))
vi.mock('@/lib/features', async (original) => ({
  ...(await original<typeof import('@/lib/features')>()),
  getFeatures: vi.fn(),
}))
vi.mock('@/lib/payment-providers', () => ({ getPaymentProvider: vi.fn() }))
vi.mock('@/lib/db', () => ({
  db: {
    user: { findUnique: vi.fn() },
    appSetting: { findMany: vi.fn(), deleteMany: vi.fn(), updateMany: vi.fn() },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { getFeatures, PLAN_FEATURES } from '@/lib/features'
import { getPaymentProvider } from '@/lib/payment-providers'
import { integrationCatalog } from '@/features/integrations/Lib/integrationCatalog'
import {
  disconnectIntegration,
  getIntegrations,
  testPaymentConnection,
} from '@/features/integrations/Actions/integrationActions'

const ALL = PLAN_FEATURES['white-label']
const byId = (list: ReturnType<typeof integrationCatalog>) =>
  Object.fromEntries(list.map((i) => [i.id, i]))

describe('integrationCatalog', () => {
  it('shows nothing connected for a fresh workshop', () => {
    const list = integrationCatalog({}, ALL)
    expect(list.filter((i) => i.status === 'connected')).toEqual([])
  })

  it('connects a provider only when it is the selected one and its credentials are saved', () => {
    const s = {
      'email.provider': 'resend',
      'email.resend.apiKey': 're_x',
      'email.resend.fromEmail': 'shop@example.com',
      // Postmark has a key but is not the selected provider.
      'email.postmark.apiKey': 'pm_x',
      'email.postmark.fromEmail': 'x@example.com',
      // Twilio selected but no token saved.
      'sms.provider': 'twilio',
      'sms.twilio.accountSid': 'AC1',
    }
    const list = byId(integrationCatalog(s, ALL))
    expect(list.resend).toMatchObject({
      status: 'connected',
      detail: 'Sends as shop@example.com',
      canTest: true,
      canDisconnect: true,
    })
    expect(list.postmark.status).toBe('available')
    expect(list.twilio.status).toBe('available')
  })

  it('reports payment mode and whether invoices offer it, from the settings', () => {
    const list = byId(
      integrationCatalog(
        {
          'payment.stripe.secretKey': 'sk_test_1',
          'payment.providersEnabled': 'stripe',
          'payment.paypal.clientId': 'a',
          'payment.paypal.clientSecret': 'b',
          'payment.paypal.useSandbox': 'true',
        },
        ALL
      )
    )
    expect(list.stripe).toMatchObject({
      status: 'connected',
      detail: 'Test mode · offered on invoices',
    })
    expect(list.paypal).toMatchObject({
      status: 'connected',
      detail: 'Sandbox · not offered on invoices yet',
    })
    expect(list.vipps.status).toBe('available')
  })

  it('correctly reports availability and settings link for all implemented integrations', () => {
    const list = byId(integrationCatalog({}, ALL))
    for (const id of [
      'google-calendar',
      'microsoft-365',
      'zoom',
      'quickbooks',
      'vegvesen',
      'regcheck',
      'openapi-automotive',
    ]) {
      expect(list[id], id).toMatchObject({
        status: 'available',
        canDisconnect: false,
        canTest: false,
      })
      expect(list[id].manageHref, id).toBe(`/settings/integrations/${id}`)
    }
    expect(list.nhtsa.status).toBe('built-in')
    expect(list.rdw.status).toBe('built-in')
  })

  it('marks integrations as connected when their credentials are saved', () => {
    const settings = {
      'vehicle.regcheck.username': 'testuser',
      'vehicle.vegvesen.apiKey': 'testkey',
      'vehicle.openapi.token': 'testtoken',
      'calendar.google.accessToken': 'ya29.test',
      'calendar.microsoft.accessToken': 'ms.test',
      'video.zoom.accessToken': 'zoom.test',
      'accounting.quickbooks.accessToken': 'qb.test',
      'accounting.quickbooks.realmId': '123456',
    }
    const list = byId(integrationCatalog(settings, ALL))
    for (const id of [
      'google-calendar',
      'microsoft-365',
      'zoom',
      'quickbooks',
      'vegvesen',
      'regcheck',
      'openapi-automotive',
    ]) {
      expect(list[id], id).toMatchObject({
        status: 'connected',
        canDisconnect: true,
        canTest: true,
      })
    }
  })

  it('marks plan-locked services as locked, not available', () => {
    const list = byId(
      integrationCatalog({ 'ai.provider': 'openai', 'ai.apiKey': 'sk-x' }, { ...ALL, ai: false })
    )
    expect(list.openai.status).toBe('locked')
  })

  it('carries no credential in anything it returns', () => {
    const secrets = {
      'ai.provider': 'openai',
      'ai.apiKey': 'sk-SECRET-AI',
      'payment.stripe.secretKey': 'sk_live_SECRET',
      'email.provider': 'smtp',
      'email.smtp.host': 'h',
      'email.smtp.fromEmail': 'f@x',
      'email.smtp.pass': 'SECRET-PASS',
    }
    const payload = JSON.stringify(integrationCatalog(secrets, ALL))
    for (const secret of ['sk-SECRET-AI', 'sk_live_SECRET', 'SECRET-PASS'])
      expect(payload).not.toContain(secret)
  })
})

describe('integration actions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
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
    vi.mocked(getFeatures).mockResolvedValue(ALL)
  })

  it('reads settings inside the workshop only', async () => {
    vi.mocked(db.appSetting.findMany).mockResolvedValue([] as never)
    await getIntegrations()
    expect(vi.mocked(db.appSetting.findMany).mock.calls[0][0]).toMatchObject({
      where: { organizationId: 'org-a' },
    })
  })

  it('disconnects Stripe: its keys removed, and taken off invoices', async () => {
    vi.mocked(db.appSetting.findMany).mockResolvedValue([
      { key: 'payment.providersEnabled', value: 'stripe,paypal' },
    ] as never)
    const result = await disconnectIntegration({ id: 'stripe' })
    expect(result.success).toBe(true)
    expect(vi.mocked(db.appSetting.deleteMany).mock.calls[0][0]).toEqual({
      where: {
        organizationId: 'org-a',
        key: {
          in: [
            'payment.stripe.secretKey',
            'payment.stripe.publishableKey',
            'payment.stripe.webhookSecret',
          ],
        },
      },
    })
    expect(vi.mocked(db.appSetting.updateMany).mock.calls[0][0]).toEqual({
      where: { organizationId: 'org-a', key: 'payment.providersEnabled' },
      data: { value: 'paypal' },
    })
  })

  it('clears the selected email provider only if it was the one disconnected', async () => {
    vi.mocked(db.appSetting.findMany).mockResolvedValue([
      { key: 'email.provider', value: 'postmark' },
    ] as never)
    await disconnectIntegration({ id: 'resend' })
    const keys = (
      vi.mocked(db.appSetting.deleteMany).mock.calls[0][0] as { where: { key: { in: string[] } } }
    ).where.key.in
    expect(keys).not.toContain('email.provider')
    expect(keys).toContain('email.resend.apiKey')
  })

  it('refuses to disconnect something this page does not own', async () => {
    const result = await disconnectIntegration({ id: 'unknown-service-provider' })
    expect(result.success).toBe(false)
    expect(db.appSetting.deleteMany).not.toHaveBeenCalled()
  })

  it('disconnects QuickBooks: removes its tokens and realmId', async () => {
    vi.mocked(db.appSetting.findMany).mockResolvedValue([] as never)
    const result = await disconnectIntegration({ id: 'quickbooks' })
    expect(result.success).toBe(true)
    expect(vi.mocked(db.appSetting.deleteMany).mock.calls[0][0]).toEqual({
      where: {
        organizationId: 'org-a',
        key: {
          in: [
            'accounting.quickbooks.clientId',
            'accounting.quickbooks.clientSecret',
            'accounting.quickbooks.realmId',
            'accounting.quickbooks.accessToken',
            'accounting.quickbooks.refreshToken',
            'accounting.quickbooks.expiresAt',
            'accounting.quickbooks.useSandbox',
          ],
        },
      },
    })
  })

  it('tests a payment provider against the provider, and says plainly when it fails', async () => {
    vi.mocked(db.appSetting.findMany).mockResolvedValue([] as never)
    const validateCredentials = vi.fn().mockResolvedValue(undefined)
    vi.mocked(getPaymentProvider).mockReturnValue({ validateCredentials } as never)
    expect((await testPaymentConnection({ id: 'stripe' })).data).toEqual({ id: 'stripe', ok: true })
    expect(validateCredentials).toHaveBeenCalled()

    validateCredentials.mockRejectedValue(new Error('401'))
    const failed = await testPaymentConnection({ id: 'stripe' })
    expect(failed.success).toBe(false)
    expect(failed.error).toMatch(/did not accept the saved credentials/)
  })
})
