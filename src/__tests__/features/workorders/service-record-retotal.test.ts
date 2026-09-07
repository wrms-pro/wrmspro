/**
 * An invoice's stored totals come from its own lines, not from the browser.
 *
 * `serviceSchema` accepts `subtotal`, `taxAmount`, `discountAmount` and
 * `totalAmount` from the client, and `createServiceRecord` /
 * `updateServiceRecord` wrote them exactly as sent. So a work order's
 * `totalAmount` did not have to agree with the parts and labour beneath it --
 * whatever the form posted was what got stored, and what got charged.
 *
 * Phase 1 found and fixed precisely this on quotes ("Quote totals were entirely
 * client-supplied and never recomputed server-side") and did not check the
 * record that actually becomes the invoice. `retotalQuote` was written then;
 * `retotalServiceRecord` already existed and was called from exactly one place,
 * `addPartToServiceRecord`.
 *
 * A stored total that disagrees with its lines is also the "DRIFT" the
 * reconciliation script looks for, and the Float -> Decimal migration would
 * make it permanent.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn().mockResolvedValue(undefined),
  logAuditAfterResponse: vi.fn(),
}))
vi.mock('@/lib/notification-bus', () => ({ notificationBus: { emit: vi.fn() } }))
vi.mock('@/features/inventory/Lib/onInventoryChanged', () => ({ onInventoryChanged: vi.fn() }))
vi.mock('@/lib/resolve-upload-path', () => ({ resolveUploadPath: vi.fn((u: string) => u) }))
vi.mock('@/lib/db', () => ({
  db: {
    user: { findUnique: vi.fn() },
    vehicle: { findFirst: vi.fn(), update: vi.fn() },
    customer: { findFirst: vi.fn() },
    organization: { findUnique: vi.fn() },
    appSetting: { findMany: vi.fn(), updateMany: vi.fn() },
    technician: { findFirst: vi.fn() },
    serviceRecord: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
  },
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { createServiceRecord } from '@/features/vehicles/Actions/serviceActions'
import { tenantTx } from '../../helpers/retotal-tx'

const ORG = 'org-a'

/** A tx whose stored lines total 250.00, whatever the caller claimed. */
function transactionWithLines(recordId: string) {
  const update = vi.fn().mockResolvedValue({ id: recordId })
  const tx = {
    serviceRecord: {
      create: vi.fn().mockResolvedValue({ id: recordId, invoiceNumber: 'INV-1', vehicleId: null }),
      // What retotalServiceRecord reads to learn the tax and discount rules.
      findFirst: vi.fn().mockResolvedValue({
        discountType: null,
        discountValue: 0,
        taxRate: 0,
        taxInclusive: false,
      }),
      update,
    },
    servicePart: { createMany: vi.fn(), findMany: vi.fn().mockResolvedValue([{ total: 150 }]) },
    serviceLabor: { createMany: vi.fn(), findMany: vi.fn().mockResolvedValue([{ total: 100 }]) },
    serviceAttachment: { createMany: vi.fn() },
    inventoryPart: { findMany: vi.fn().mockResolvedValue([]) },
    stockMovement: { createMany: vi.fn() },
    // retotal upserts the invoice now: the row it used to skip when absent is
    // the row nothing else ever created.
    invoice: { findUnique: vi.fn().mockResolvedValue(null), update: vi.fn(), upsert: vi.fn() },
    // The customer lookup moved inside the transaction with the rest of
    // createServiceRecord, so the stand-in has to answer it too.
    customer: { findFirst: vi.fn().mockResolvedValue({ id: 'cust-a', taxExempt: false }) },
    vehicle: { findFirst: vi.fn().mockResolvedValue(null), update: vi.fn() },
    // Settings and the invoice-number counter, both read inside the same
    // transaction now.
    appSetting: { findMany: vi.fn().mockResolvedValue([]) },
    organization: { findUnique: vi.fn().mockResolvedValue({ name: 'Acme' }) },
  }
  return { tx, update }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getCachedSession).mockResolvedValue({
    user: { id: 'user-1', email: 'owner@example.com' },
  } as never)
  vi.mocked(getCachedMembership).mockResolvedValue({
    organizationId: ORG,
    role: 'owner',
    roleId: null,
    customRole: null,
  } as never)
  vi.mocked(db.user.findUnique).mockResolvedValue({ isSuperAdmin: false } as never)
  vi.mocked(db.appSetting.findMany).mockResolvedValue([] as never)
  vi.mocked(db.appSetting.updateMany).mockResolvedValue({ count: 0 } as never)
  vi.mocked(db.organization.findUnique).mockResolvedValue({ name: 'Workshop A' } as never)
  vi.mocked(db.technician.findFirst).mockResolvedValue(null as never)
  vi.mocked(db.$queryRaw).mockResolvedValue([{ max: null }] as never)
  vi.mocked(db.customer.findFirst).mockResolvedValue({
    id: 'cust-a',
    taxExempt: false,
  } as never)
})

describe('createServiceRecord', () => {
  it('overwrites a client-supplied total with one computed from the lines', async () => {
    const { tx, update } = transactionWithLines('sr-1')
    vi.mocked(db.$transaction).mockImplementation(async (fn: any) => fn(tenantTx(tx)))

    const result = await createServiceRecord({
      vehicleId: null,
      customerId: 'cust-a',
      title: 'Counter sale',
      // The lines below add up to 250. These do not.
      subtotal: 1,
      taxAmount: 0,
      discountAmount: 0,
      totalAmount: 1,
      partItems: [{ name: 'Filter', quantity: 1, unitPrice: 150, total: 150 }],
      laborItems: [{ description: 'Fit', hours: 1, rate: 100, total: 100 }],
    })

    expect(result.success).toBe(true)
    expect(update, 'the record was never re-totalled').toHaveBeenCalled()

    // Money reaches a DECIMAL column as an exact decimal string, so read it
    // numerically -- the assertion is about the value, not its rendering.
    const written = update.mock.calls[0][0].data
    expect(Number(written.subtotal)).toBe(250)
    expect(Number(written.totalAmount)).toBe(250)
  })

  it('reads the lines back from the database, not from the payload', async () => {
    // The point of re-totalling: what was stored is what counts. A payload line
    // total that was never written cannot influence the answer.
    const { tx, update } = transactionWithLines('sr-2')
    vi.mocked(db.$transaction).mockImplementation(async (fn: any) => fn(tenantTx(tx)))

    await createServiceRecord({
      vehicleId: null,
      customerId: 'cust-a',
      title: 'Counter sale',
      subtotal: 9999,
      totalAmount: 9999,
      partItems: [{ name: 'Filter', quantity: 1, unitPrice: 9999, total: 9999 }],
      laborItems: [],
    })

    expect(tx.servicePart.findMany).toHaveBeenCalled()
    expect(tx.serviceLabor.findMany).toHaveBeenCalled()
    expect(Number(update.mock.calls[0][0].data.totalAmount)).toBe(250)
  })

  it('re-totals inside the transaction', async () => {
    // Outside it, a failure would leave the lines written and the totals stale
    // -- exactly the drift this prevents.
    const { tx, update } = transactionWithLines('sr-3')
    let insideTransaction = false
    vi.mocked(db.$transaction).mockImplementation(async (fn: any) => {
      insideTransaction = true
      const out = await fn(tenantTx(tx))
      insideTransaction = false
      return out
    })

    update.mockImplementation(async () => {
      expect(insideTransaction, 're-total ran outside the transaction').toBe(true)
      return { id: 'sr-3' }
    })

    await createServiceRecord({
      vehicleId: null,
      customerId: 'cust-a',
      title: 'Counter sale',
      partItems: [{ name: 'Filter', quantity: 1, unitPrice: 150, total: 150 }],
      laborItems: [{ description: 'Fit', hours: 1, rate: 100, total: 100 }],
    })

    expect(update).toHaveBeenCalled()
  })
})
