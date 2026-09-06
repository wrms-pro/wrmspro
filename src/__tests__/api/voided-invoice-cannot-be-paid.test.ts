/**
 * A withdrawn invoice cannot be paid.
 *
 * The share link keeps working after a void, deliberately: the customer was
 * sent a document and should still be able to see it. What the endpoint behind
 * that link must not do is take their card details for it.
 *
 * Nothing in the checkout route knew voiding existed. It loaded the invoice,
 * computed a balance from the line items — which a void does not change, since
 * voiding withdraws the document rather than zeroing it — found the balance
 * positive, and created a payment session. Refunding money taken that way is a
 * great deal harder than refusing it, and the refusal is one `if`.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest'

vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => null) }))
vi.mock('@/lib/portal-slug', () => ({ resolvePortalOrg: vi.fn(async () => null) }))
vi.mock('@/lib/payment-providers', () => ({
  getPaymentProvider: vi.fn(),
  // Synchronous in the real module: an async stub returns a Promise and
  // `enabledProviders.includes` is then not a function.
  getEnabledProviders: vi.fn(() => ['stripe']),
}))
vi.mock('@/lib/db', () => ({
  db: {
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
    invoice: { findFirst: vi.fn() },
    // Payment provider settings, read after the void guard.
    appSetting: { findMany: vi.fn() },
  },
}))

import { db } from '@/lib/db'
import { getPaymentProvider } from '@/lib/payment-providers'
import { POST } from '@/app/api/public/share/invoice/[orgId]/[token]/checkout/route'

const ORG = 'org-a'
const TOKEN = 'share-token'

/** An invoice for 100.00 with nothing paid against it. */
function invoiceRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'inv-1',
    serviceRecordId: 'sr-1',
    organizationId: ORG,
    voidedAt: null,
    totalAmount: 100,
    cost: 0,
    discountType: null,
    discountValue: 0,
    taxRate: 0,
    taxInclusive: false,
    manuallyPaid: false,
    payments: [],
    serviceRecord: {
      id: 'sr-1',
      totalAmount: 100,
      cost: 0,
      discountType: null,
      discountValue: 0,
      taxRate: 0,
      taxInclusive: false,
      manuallyPaid: false,
      partItems: [{ total: 100 }],
      laborItems: [],
      vehicle: { organizationId: ORG },
    },
    ...overrides,
  }
}

function checkout(body: unknown = { provider: 'stripe', amount: 100 }) {
  return POST(
    new Request(`https://shop.test/api/public/share/invoice/${ORG}/${TOKEN}/checkout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ orgId: ORG, token: TOKEN }) }
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  vi.mocked(db.appSetting.findMany).mockResolvedValue([] as never)
  vi.mocked(getPaymentProvider).mockReturnValue({
    createCheckout: vi.fn(async () => ({ url: 'https://pay.test/session' })),
  } as never)
})

describe('checkout on a withdrawn invoice', () => {
  it('is refused, and no payment session is created', async () => {
    vi.mocked(db.invoice.findFirst).mockResolvedValue(
      invoiceRow({ voidedAt: new Date('2026-09-01T10:00:00Z') }) as never
    )

    const res = await checkout()

    expect(res.status).toBe(400)
    expect(vi.mocked(getPaymentProvider), 'a payment session was created').not.toHaveBeenCalled()
  })

  it('says why, rather than failing as though the invoice were missing', async () => {
    // 404 would be the lazy refusal and it would be a lie: the customer is
    // holding a real document, and "not found" sends them hunting.
    vi.mocked(db.invoice.findFirst).mockResolvedValue(
      invoiceRow({ voidedAt: new Date('2026-09-01T10:00:00Z') }) as never
    )

    const res = await checkout()
    const body = (await res.json()) as { error: string }

    expect(body.error).toMatch(/cancelled/i)
  })

  it('refuses before the balance is computed, so a positive balance cannot let it through', async () => {
    // Voiding withdraws the document; it does not zero the line items. The
    // balance on a voided invoice is still positive, which is exactly why the
    // "is anything owed?" check further down never caught this.
    vi.mocked(db.invoice.findFirst).mockResolvedValue(
      invoiceRow({ voidedAt: new Date('2026-09-01T10:00:00Z') }) as never
    )

    const res = await checkout({ provider: 'stripe', amount: 100 })

    expect(res.status).toBe(400)
  })

  it('still lets a live invoice through', async () => {
    // The guard has to be about voiding and nothing else. A refusal that also
    // blocked ordinary payments would be caught in a day; one that blocked
    // none would not be caught at all.
    vi.mocked(db.invoice.findFirst).mockResolvedValue(invoiceRow() as never)

    const res = await checkout()

    expect(res.status).toBe(200)
    expect(vi.mocked(getPaymentProvider)).toHaveBeenCalled()
  })
})
