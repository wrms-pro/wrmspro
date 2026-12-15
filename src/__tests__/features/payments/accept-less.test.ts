import { beforeEach, describe, expect, it, vi } from 'vitest'
import { acceptLessTotals } from '@/features/payments/Lib/acceptLess'
import { calculateStoredTotalsExact } from '@/lib/tax'
import { Money } from '@/lib/money'

const mocks = vi.hoisted(() => ({
  requireActiveSubscription: vi.fn(),
  assertInvoiceEditable: vi.fn(),
  lockInvoiceIfPaidInFull: vi.fn(),
  revalidatePath: vi.fn(),
  withTenant: vi.fn(),
  tx: {
    serviceRecord: { findFirst: vi.fn(), update: vi.fn() },
    $queryRaw: vi.fn(),
    payment: { aggregate: vi.fn(), create: vi.fn() },
    servicePart: { findMany: vi.fn() },
    serviceLabor: { findMany: vi.fn() },
    appSetting: { findMany: vi.fn() },
    invoice: { upsert: vi.fn() },
  },
}))

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string, params?: Record<string, string>) => {
    if (key === 'notLess') return `Total is ${params?.amount}.`
    if (key === 'belowPaid') return `Paid ${params?.amount}.`
    if (key === 'unreachable') {
      return `Unreachable ${params?.amount}: ${params?.below} or ${params?.above}.`
    }
    return key
  },
}))
vi.mock('@/lib/with-auth', () => ({
  withAuth: async <T>(
    fn: (ctx: { organizationId: string; userId: string }) => Promise<T>
  ): Promise<{ success: boolean; data?: T; error?: string }> => {
    try {
      const data = await fn({ organizationId: 'org-au-1', userId: 'user-1' })
      return { success: true, data }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Unknown error' }
    }
  },
}))
vi.mock('@/lib/features', () => ({
  requireActiveSubscription: mocks.requireActiveSubscription,
}))
vi.mock('@/lib/document-lock.server', () => ({
  assertInvoiceEditable: mocks.assertInvoiceEditable,
  lockInvoiceIfPaidInFull: mocks.lockInvoiceIfPaidInFull,
}))
vi.mock('@/lib/tenant-db', () => ({
  withTenant: async <T>(orgId: string, fn: (tx: typeof mocks.tx) => Promise<T>) => {
    mocks.withTenant(orgId)
    return fn(mocks.tx)
  },
}))

import { acceptLessPayment } from '@/features/payments/Actions/acceptLessPayment'

describe('acceptLessTotals (Australian GST)', () => {
  it('computes net discount and recomputes 10% GST in tax-exclusive mode', () => {
    // $1,000 net + 10% GST = $1,100. Accept $990 => discount $100 net, GST $90, total $990.
    const res = acceptLessTotals({
      subtotal: 1000,
      taxRate: 10,
      taxInclusive: false,
      accepted: 990,
    })
    expect(res).toMatchObject({
      totals: {
        discountAmount: 100,
        taxAmount: 90,
        totalAmount: 990,
      },
    })
  })

  it('computes gross discount and backs out 10% GST in tax-inclusive mode', () => {
    // $1,100 inclusive (10% GST = $100). Accept $990 => discount $110, GST $90, total $990.
    const res = acceptLessTotals({
      subtotal: 1100,
      taxRate: 10,
      taxInclusive: true,
      accepted: 990,
    })
    expect(res).toMatchObject({
      totals: {
        discountAmount: 110,
        taxAmount: 90,
        totalAmount: 990,
      },
    })
  })

  it('hits every reachable cent or returns exact adjacent totals in 10% GST tax-exclusive mode', () => {
    const subtotal = 987.65
    const full = calculateStoredTotalsExact({
      subtotal: Money.fromNumber(subtotal),
      discountAmount: Money.zero(),
      taxRate: 10,
      taxInclusive: false,
    }).totalAmount.toNumber()

    for (let cents = 100; cents < Math.round(full * 100); cents += 73) {
      const accepted = cents / 100
      const res = acceptLessTotals({
        subtotal,
        taxRate: 10,
        taxInclusive: false,
        accepted,
      })
      expect(res).not.toBeNull()
      if (res && 'unreachable' in res) {
        expect(res.unreachable.below).toBeLessThan(accepted)
        expect(res.unreachable.above).toBeGreaterThan(accepted)
        expect(
          acceptLessTotals({
            subtotal,
            taxRate: 10,
            taxInclusive: false,
            accepted: res.unreachable.below,
          })
        ).toHaveProperty('totals')
        expect(
          acceptLessTotals({
            subtotal,
            taxRate: 10,
            taxInclusive: false,
            accepted: res.unreachable.above,
          })
        ).toHaveProperty('totals')
      } else if (res && 'totals' in res) {
        expect(res.totals.totalAmount).toBe(accepted)
      }
    }
  })

  it('returns null for zero/negative values or amounts above undiscounted total', () => {
    expect(
      acceptLessTotals({ subtotal: 100, taxRate: 10, taxInclusive: false, accepted: 110.01 })
    ).toBeNull()
    expect(
      acceptLessTotals({ subtotal: 100, taxRate: 10, taxInclusive: false, accepted: 0 })
    ).toBeNull()
    expect(
      acceptLessTotals({ subtotal: 0, taxRate: 10, taxInclusive: false, accepted: 1 })
    ).toBeNull()
  })
})

describe('acceptLessPayment server action', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.tx.serviceRecord.findFirst.mockResolvedValue({
      id: 'srv-1',
      vehicleId: 'veh-1',
      title: 'Logbook Service',
      invoiceNumber: 'INV-1001',
      customerId: 'cust-1',
      invoiceDate: new Date('2026-12-01'),
      invoiceDueDate: null,
      manuallyPaid: false,
    })
    mocks.tx.$queryRaw.mockResolvedValue([
      { status: 'completed', totalAmount: 1100, taxRate: 10, taxInclusive: false },
    ])
    mocks.tx.payment.aggregate.mockResolvedValue({ _sum: { amount: 200 } })
    mocks.tx.servicePart.findMany.mockResolvedValue([{ total: 600 }])
    mocks.tx.serviceLabor.findMany.mockResolvedValue([{ total: 400 }])
    mocks.tx.appSetting.findMany.mockResolvedValue([{ key: 'workshop.currencyCode', value: 'AUD' }])
    mocks.tx.payment.create.mockResolvedValue({ id: 'pay-2', amount: 790 })
    mocks.tx.serviceRecord.update.mockResolvedValue({})
    mocks.tx.invoice.upsert.mockResolvedValue({})
  })

  it('applies fixed discount, records remaining payment inside withTenant, and locks paid invoice', async () => {
    const res = await acceptLessPayment({
      serviceRecordId: 'srv-1',
      amount: 990,
      date: '2026-12-10',
      method: 'card',
      note: 'Goodwill adjustment',
    })

    expect(res.success).toBe(true)
    expect(res.data).toMatchObject({
      totalAmount: 990,
      amount: 790,
      previousTotal: 1100,
      writtenOff: 110,
      currencyCode: 'AUD',
    })
    expect(mocks.withTenant).toHaveBeenCalledWith('org-au-1')
    expect(mocks.tx.serviceRecord.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'srv-1' },
        data: expect.objectContaining({ discountType: 'fixed' }),
      })
    )
    expect(mocks.tx.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ amount: 790, method: 'card' }),
      })
    )
    expect(mocks.lockInvoiceIfPaidInFull).toHaveBeenCalledWith(
      mocks.tx,
      'srv-1',
      'org-au-1',
      'user-1'
    )
  })

  it('refuses cancelled and locked invoices', async () => {
    mocks.tx.$queryRaw.mockResolvedValueOnce([
      { status: 'cancelled', totalAmount: 1100, taxRate: 10, taxInclusive: false },
    ])
    const cancelledRes = await acceptLessPayment({
      serviceRecordId: 'srv-1',
      amount: 900,
      date: '2026-12-10',
      method: 'cash',
    })
    expect(cancelledRes.success).toBe(false)
    expect(cancelledRes.error).toContain('cancelled')

    mocks.assertInvoiceEditable.mockRejectedValueOnce(new Error('Invoice is locked'))
    const lockedRes = await acceptLessPayment({
      serviceRecordId: 'srv-1',
      amount: 900,
      date: '2026-12-10',
      method: 'cash',
    })
    expect(lockedRes.success).toBe(false)
    expect(lockedRes.error).toContain('locked')
  })

  it('refuses amounts below already-paid total or not below invoice total', async () => {
    const belowPaid = await acceptLessPayment({
      serviceRecordId: 'srv-1',
      amount: 150,
      date: '2026-12-10',
      method: 'cash',
    })
    expect(belowPaid.success).toBe(false)
    expect(belowPaid.error).toContain('Paid')

    const notLess = await acceptLessPayment({
      serviceRecordId: 'srv-1',
      amount: 1100,
      date: '2026-12-10',
      method: 'cash',
    })
    expect(notLess.success).toBe(false)
    expect(notLess.error).toContain('Total is')
  })

  it('skips creating a new payment when already-paid matches the accepted settlement', async () => {
    mocks.tx.payment.aggregate.mockResolvedValueOnce({ _sum: { amount: 990 } })
    const res = await acceptLessPayment({
      serviceRecordId: 'srv-1',
      amount: 990,
      date: '2026-12-10',
      method: 'other',
    })
    expect(res.success).toBe(true)
    expect(res.data?.amount).toBe(0)
    expect(mocks.tx.payment.create).not.toHaveBeenCalled()
    expect(mocks.lockInvoiceIfPaidInFull).toHaveBeenCalled()
  })
})
