/**
 * A payment webhook credits the record the provider's own data names, never
 * the one the webhook body names.
 *
 * Both webhooks are unauthenticated POSTs. Before this, each read the record
 * to credit from the body and asked the provider only "is this order paid?"
 * -- so a customer who had paid a one-dollar invoice of their own could
 * replay the callback naming another customer's invoice, the provider would
 * truthfully say "paid", and the other invoice was marked paid. Now the
 * binding this application wrote at checkout (PayPal `custom_id`, Vipps
 * `reference`) is read back from the provider and must agree with the body.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Money } from '@/lib/money'

const verifyPayment = vi.fn()
vi.mock('@/lib/payment-providers', () => ({
  getPaymentProvider: () => ({ verifyPayment }),
}))

const paymentCreate = vi.fn()
const paymentFindFirst = vi.fn()
const serviceRecordFindFirst = vi.fn()
const appSettingFindMany = vi.fn()
const tx = {
  payment: { create: paymentCreate, findFirst: paymentFindFirst },
  serviceRecord: { findFirst: serviceRecordFindFirst },
  appSetting: { findMany: appSettingFindMany },
}
vi.mock('@/lib/tenant-db', () => ({
  withTenant: (_org: string, work: (t: typeof tx) => unknown) => work(tx),
}))
vi.mock('@/lib/db', () => ({ db: { serviceRecord: { findUnique: vi.fn() } } }))
vi.mock('@/lib/request-context', () => ({
  requestLogger: async () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() }),
}))

import { POST as paypal } from '@/app/api/webhooks/paypal/route'
import { POST as vipps } from '@/app/api/webhooks/vipps/route'

const ORG = 'org-a'
const OWN = 'record-own'
const VICTIM = 'record-victim'

function post(url: string, body: unknown): Request {
  return new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  paymentFindFirst.mockResolvedValue(null)
  serviceRecordFindFirst.mockResolvedValue({ id: VICTIM })
  appSettingFindMany.mockResolvedValue([
    { key: 'payment.paypal.clientId', value: 'x' },
    { key: 'payment.vipps.clientId', value: 'x' },
    { key: 'payment.vipps.clientSecret', value: 'x' },
    { key: 'payment.vipps.subscriptionKey', value: 'x' },
    { key: 'payment.vipps.merchantSerialNumber', value: 'x' },
  ])
})

describe('PayPal webhook', () => {
  const event = (customId: string) => ({
    event_type: 'PAYMENT.CAPTURE.COMPLETED',
    resource: {
      id: 'cap-1',
      custom_id: customId,
      supplementary_data: { related_ids: { order_id: 'order-1' } },
    },
  })

  it('refuses a body that names a record the order was not created for', async () => {
    // PayPal's copy of the order says it was for OWN; the body claims VICTIM.
    verifyPayment.mockResolvedValue({
      paid: true,
      amount: Money.fromString('1.00'),
      reference: `${OWN}:${ORG}`,
    })

    const res = await paypal(post('http://x/api/webhooks/paypal', event(`${VICTIM}:${ORG}`)))

    expect(res.status).toBe(400)
    expect(paymentCreate).not.toHaveBeenCalled()
  })

  it('refuses when the provider returns no binding at all', async () => {
    verifyPayment.mockResolvedValue({ paid: true, amount: Money.fromString('1.00') })

    const res = await paypal(post('http://x/api/webhooks/paypal', event(`${OWN}:${ORG}`)))

    expect(res.status).toBe(400)
    expect(paymentCreate).not.toHaveBeenCalled()
  })

  it('credits the record when the order agrees', async () => {
    verifyPayment.mockResolvedValue({
      paid: true,
      amount: Money.fromString('1.00'),
      reference: `${OWN}:${ORG}`,
    })
    serviceRecordFindFirst.mockResolvedValue({ id: OWN })

    const res = await paypal(post('http://x/api/webhooks/paypal', event(`${OWN}:${ORG}`)))

    expect(res.status).toBe(200)
    expect(paymentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ serviceRecordId: OWN, externalId: 'order-1' }),
      })
    )
  })
})

describe('Vipps webhook', () => {
  it('refuses metadata that disagrees with the record the reference encodes', async () => {
    const res = await vipps(
      post('http://x/api/webhooks/vipps', {
        reference: `inv-${OWN}-1700000000`,
        metadata: { orgId: ORG, serviceRecordId: VICTIM },
      })
    )

    expect(res.status).toBe(400)
    expect(verifyPayment).not.toHaveBeenCalled()
    expect(paymentCreate).not.toHaveBeenCalled()
  })

  it('refuses when Vipps answers about a different reference', async () => {
    verifyPayment.mockResolvedValue({
      paid: true,
      amount: Money.fromString('1.00'),
      reference: 'inv-other-1',
    })

    const res = await vipps(
      post('http://x/api/webhooks/vipps', {
        reference: `inv-${OWN}-1700000000`,
        metadata: { orgId: ORG, serviceRecordId: OWN },
      })
    )

    expect(res.status).toBe(400)
    expect(paymentCreate).not.toHaveBeenCalled()
  })

  it('credits the record the reference encodes', async () => {
    const reference = `inv-${OWN}-1700000000`
    verifyPayment.mockResolvedValue({ paid: true, amount: Money.fromString('1.00'), reference })
    serviceRecordFindFirst.mockResolvedValue({ id: OWN })

    const res = await vipps(
      post('http://x/api/webhooks/vipps', {
        reference,
        metadata: { orgId: ORG, serviceRecordId: OWN },
      })
    )

    expect(res.status).toBe(200)
    expect(paymentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ serviceRecordId: OWN, externalId: reference }),
      })
    )
  })
})
