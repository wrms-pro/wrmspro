import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DEMO_ORG_ID } from '@/lib/api-demo-guard'

// Ensure external network / SDK calls would fail or be detectable if reached
const mockFetch = vi.fn().mockRejectedValue(new Error('Real network call should not be reached'))
vi.stubGlobal('fetch', mockFetch)

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
}))

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(async () => null),
  getCachedMembership: vi.fn(async () => null),
}))

vi.mock('@/lib/db', () => ({
  db: {
    appSetting: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(null),
    },
    systemSetting: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(null),
    },
    $transaction: vi.fn(),
  },
}))

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn(() => {
    throw new Error('withTenant should not be called when demo cost guard short-circuits')
  }),
}))

const mockS3Send = vi.fn().mockRejectedValue(new Error('Real AWS S3 should not be called'))
vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: class {
    send = mockS3Send
  },
  PutObjectCommand: class {},
  GetObjectCommand: class {},
  HeadObjectCommand: class {},
  DeleteObjectCommand: class {},
  NotFound: class extends Error {},
}))

vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: vi.fn().mockRejectedValue(new Error('Real S3 presigner should not be called')),
}))

vi.mock('stripe', () => ({
  default: class {
    checkout = {
      sessions: {
        create: vi.fn().mockRejectedValue(new Error('Real Stripe API should not be called')),
        retrieve: vi.fn().mockRejectedValue(new Error('Real Stripe API should not be called')),
      },
    }
  },
}))

describe('Demo AWS & External API Cost Guards', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sendOrgSms short-circuits for DEMO_ORG_ID without calling Twilio/Vonage/Telnyx', async () => {
    const { sendOrgSms } = await import('@/lib/sms')
    const res = await sendOrgSms(DEMO_ORG_ID, { to: '+61400000000', body: 'Hello' })
    expect(res.providerMsgId).toMatch(/^demo-mock-sms-/)
    expect(res.to).toBe('+61400000000')
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('sendOrgMail short-circuits for DEMO_ORG_ID without calling SES/SMTP/Email APIs', async () => {
    const { sendOrgMail } = await import('@/lib/email')
    await expect(
      sendOrgMail(DEMO_ORG_ID, {
        from: 'test@example.com',
        to: 'customer@example.com',
        subject: 'Test',
        html: '<p>Test</p>',
      })
    ).resolves.toBeUndefined()
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('sendOrgWhatsapp short-circuits for DEMO_ORG_ID without calling WhatsApp providers', async () => {
    const { sendOrgWhatsapp } = await import('@/lib/whatsapp')
    const res = await sendOrgWhatsapp(DEMO_ORG_ID, { to: '+61400000000', body: 'Hi' })
    expect(res.messageId).toMatch(/^demo-mock-wa-/)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('sendTelegramMessage short-circuits for DEMO_ORG_ID without calling Telegram API', async () => {
    const { sendTelegramMessage } = await import('@/lib/telegram')
    const res = await sendTelegramMessage(DEMO_ORG_ID, { chatId: '12345', text: 'Hi' })
    expect(res).toEqual({ messageId: 0 })
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('AI helpers short-circuit for DEMO_ORG_ID without calling OpenAI/Anthropic', async () => {
    const { generateServiceDescription, visionCompletion, testAiConnection } = await import(
      '@/lib/ai'
    )
    const desc = await generateServiceDescription(DEMO_ORG_ID, {
      vehicleMake: 'Toyota',
      vehicleModel: 'Hilux',
      vehicleYear: 2022,
      serviceType: 'maintenance',
      serviceTitle: 'Logbook Service',
      parts: [],
      labor: [],
    })
    expect(desc).toContain('Demo mode')
    expect(await visionCompletion(DEMO_ORG_ID, 'sys', 'user', 'https://example.com/a.jpg')).toBe(
      '{}'
    )
    expect(await testAiConnection(DEMO_ORG_ID)).toBe(true)
  })

  it('Stripe, PayPal, and Vipps providers short-circuit for DEMO_ORG_ID', async () => {
    const { StripeProvider } = await import('@/lib/payment-providers/stripe')
    const { PayPalProvider } = await import('@/lib/payment-providers/paypal')
    const { VippsProvider } = await import('@/lib/payment-providers/vipps')

    const req = {
      orgId: DEMO_ORG_ID,
      serviceRecordId: 'sr-1',
      invoiceNumber: 'INV-1',
      amount: 100,
      currency: 'AUD',
      description: 'Test Invoice',
      successUrl: 'https://wrmspro.com.au/success',
      cancelUrl: 'https://wrmspro.com.au/cancel',
    }

    const stripeRes = await new StripeProvider('sk_test_fake').createCheckout(req)
    expect(stripeRes.externalId).toMatch(/^demo-mock-stripe-/)
    expect(stripeRes.redirectUrl).toBe(req.successUrl)

    const paypalRes = await new PayPalProvider({
      clientId: 'id',
      clientSecret: 'sec',
      useSandbox: true,
    }).createCheckout(req)
    expect(paypalRes.externalId).toMatch(/^demo-mock-paypal-/)

    const vippsRes = await new VippsProvider({
      clientId: 'id',
      clientSecret: 'sec',
      subscriptionKey: 'sub',
      merchantSerialNumber: 'msn',
      useTestMode: true,
    }).createCheckout(req)
    expect(vippsRes.externalId).toMatch(/^demo-mock-vipps-/)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('S3StorageDriver short-circuits put, delete, and signedUploadUrl for DEMO_ORG_ID', async () => {
    const { S3StorageDriver } = await import('@/lib/storage/s3-driver')
    const driver = new S3StorageDriver('test-bucket', 'ap-southeast-2')
    const key = {
      organizationId: DEMO_ORG_ID,
      category: 'vehicle' as const,
      filename: 'test.jpg',
    }

    await expect(driver.put(key, new Uint8Array([1, 2, 3]), 'image/jpeg')).resolves.toBeUndefined()
    await expect(driver.delete(key)).resolves.toBeUndefined()
    const signed = await driver.signedUploadUrl(key, 'video/mp4', 900)
    expect(signed).toBe(`/api/protected/files/${DEMO_ORG_ID}/vehicle/test.jpg`)
    expect(mockS3Send).not.toHaveBeenCalled()
  })

  it('deliverOnce short-circuits webhook HTTP delivery for DEMO_ORG_ID', async () => {
    const { deliverOnce } = await import('@/features/webhooks/Lib/deliver')
    await expect(deliverOnce('del-1', DEMO_ORG_ID)).resolves.toBeUndefined()
    expect(mockFetch).not.toHaveBeenCalled()
  })
})
