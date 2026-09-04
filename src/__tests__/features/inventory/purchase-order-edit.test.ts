/**
 * Editing a draft purchase order.
 *
 * The status rule carries most of the weight. An order that has been sent
 * exists in two places -- here and at the supplier -- and editing our copy
 * makes them disagree with nothing recording that they ever did. An order with
 * goods against it has quantities the receipt was reconciled to, and moving
 * those leaves stock matching no order. Both want a cancellation and a new
 * order, which is why this refuses rather than warning.
 *
 * Lines reconcile by id, which is what the optional `id` on `poLineSchema` is
 * for: an id that exists is an update, no id is a new line, and an existing
 * line the caller did not send back is gone. Getting that wrong in the quiet
 * direction -- keeping a line the user deleted -- would leave an order that
 * costs more than the screen it was edited on says.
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
vi.mock('@/lib/db', () => ({
  db: {
    user: { findUnique: vi.fn() },
    supplier: { findFirst: vi.fn() },
    purchaseOrder: { findFirst: vi.fn(), update: vi.fn() },
    purchaseOrderLine: {
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { updatePurchaseOrder } from '@/features/inventory/Actions/purchaseOrderActions'

const ORG = 'org-a'

function order(over: Record<string, unknown> = {}) {
  return {
    id: 'po-1',
    status: 'draft',
    lines: [
      { id: 'line-1', receivedQty: '0.0000' },
      { id: 'line-2', receivedQty: '0.0000' },
    ],
    ...over,
  }
}

const input = (lines: unknown[]) => ({
  purchaseOrderId: 'po-1',
  supplierId: 'sup-1',
  lines,
})

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getCachedSession).mockResolvedValue({
    user: { id: 'user-1', email: 'erik@example.com' },
  } as never)
  vi.mocked(getCachedMembership).mockResolvedValue({
    organizationId: ORG,
    role: 'owner',
    roleId: null,
    customRole: null,
  } as never)
  vi.mocked(db.user.findUnique).mockResolvedValue({ isSuperAdmin: false } as never)
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  vi.mocked(db.supplier.findFirst).mockResolvedValue({ id: 'sup-1' } as never)
  vi.mocked(db.purchaseOrder.findFirst).mockResolvedValue(order() as never)
})

describe('updatePurchaseOrder', () => {
  it('refuses once the order has been sent, and says what to do instead', async () => {
    vi.mocked(db.purchaseOrder.findFirst).mockResolvedValue(order({ status: 'sent' }) as never)

    const result = await updatePurchaseOrder(
      input([{ id: 'line-1', description: 'Oil', quantity: 1, unitCost: 10 }])
    )

    expect(result.success).toBe(false)
    expect(result.error).toContain('sent')
    expect(db.purchaseOrder.update).not.toHaveBeenCalled()
    expect(db.purchaseOrderLine.deleteMany).not.toHaveBeenCalled()
  })

  it('refuses when goods are already booked against it', async () => {
    vi.mocked(db.purchaseOrder.findFirst).mockResolvedValue(
      order({ lines: [{ id: 'line-1', receivedQty: '2.0000' }] }) as never
    )

    const result = await updatePurchaseOrder(
      input([{ id: 'line-1', description: 'Oil', quantity: 1, unitCost: 10 }])
    )

    expect(result.success).toBe(false)
    expect(result.error).toContain('goods')
    expect(db.purchaseOrderLine.deleteMany).not.toHaveBeenCalled()
  })

  it('rejects a supplier from another workshop', async () => {
    vi.mocked(db.supplier.findFirst).mockResolvedValue(null as never)

    const result = await updatePurchaseOrder(
      input([{ id: 'line-1', description: 'Oil', quantity: 1, unitCost: 10 }])
    )

    expect(result.success).toBe(false)
    expect(result.error).toContain('Supplier not found')
  })

  it('removes the lines the caller did not send back', async () => {
    // line-2 is absent from the input, so it was deleted on screen.
    const result = await updatePurchaseOrder(
      input([{ id: 'line-1', description: 'Oil', quantity: 2, unitCost: 10 }])
    )

    expect(result.success).toBe(true)
    expect(db.purchaseOrderLine.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['line-2'] } },
    })
  })

  it('updates a line that exists and creates one that does not', async () => {
    const result = await updatePurchaseOrder(
      input([
        { id: 'line-1', description: 'Oil', quantity: 2, unitCost: 10 },
        { id: 'line-2', description: 'Filter', quantity: 1, unitCost: 8 },
        { description: 'Wiper blades', quantity: 2, unitCost: 12 },
      ])
    )

    expect(result.success).toBe(true)
    expect(db.purchaseOrderLine.update).toHaveBeenCalledTimes(2)
    expect(db.purchaseOrderLine.create).toHaveBeenCalledTimes(1)
    expect(db.purchaseOrderLine.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ description: 'Wiper blades', purchaseOrderId: 'po-1' }),
      })
    )
  })

  it('treats an id the caller invented as a new line', async () => {
    // A client that generates optimistic ids must not be able to make this
    // update a row that is not on the order -- or one on someone else's.
    const result = await updatePurchaseOrder(
      input([{ id: 'line-from-another-order', description: 'Oil', quantity: 1, unitCost: 10 }])
    )

    expect(result.success).toBe(true)
    expect(db.purchaseOrderLine.update).not.toHaveBeenCalled()
    expect(db.purchaseOrderLine.create).toHaveBeenCalledTimes(1)
  })

  it('retotals from the lines, exactly', async () => {
    // 0.25 x 18.99 = 4.7475, which a double carries as 4.747499999999999.
    await updatePurchaseOrder(
      input([
        { id: 'line-1', description: 'Oil', quantity: 0.25, unitCost: 18.99 },
        { id: 'line-2', description: 'Filter', quantity: 3, unitCost: 8.5 },
      ])
    )

    expect(db.purchaseOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          subtotal: '30.2475',
          taxAmount: '0.0000',
          totalAmount: '30.2475',
        }),
      })
    )
  })
})
