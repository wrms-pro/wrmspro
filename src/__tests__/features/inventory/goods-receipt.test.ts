/**
 * Receiving goods against a purchase order.
 *
 * Two things this has to get right, and both are about decimals.
 *
 * **Not more than was ordered.** Nothing else caps it: the received quantity
 * increments `InventoryPart.quantity` directly, so receiving 1000 against a
 * line of 10 raises stock by 990 units that were never bought, and the stock
 * ledger records it as a legitimate purchase-order receipt. There is no later
 * reconciliation that would notice.
 *
 * **Compared exactly.** Quantities here are `DECIMAL(19,4)` and fractional
 * quantities are ordinary -- parts sold by weight or volume. 0.1 already
 * received plus 0.2 arriving against an order of 0.3 is an exact fill, and in
 * doubles it is 0.30000000000000004, which a float comparison rejects as an
 * over-receipt. A guard that refuses correct deliveries is worse than no guard,
 * because it is the ordinary case that fails.
 *
 * The same comparison decides whether the order is fully received and closes,
 * so a line short by 1e-13 would hold an order open forever.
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
    purchaseOrder: { findFirst: vi.fn(), update: vi.fn() },
    purchaseOrderLine: { update: vi.fn(), findMany: vi.fn() },
    inventoryPart: { update: vi.fn() },
    stockMovement: { create: vi.fn() },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { receiveGoods } from '@/features/inventory/Actions/purchaseOrderActions'

const ORG = 'org-a'

/** A purchase-order line as Prisma hands it back: Decimal columns as strings. */
function line(over: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'line-1',
    description: 'Engine oil 5W-30',
    quantity: '10.0000',
    receivedQty: '0.0000',
    unitCost: '18.9900',
    lineTotal: '189.9000',
    inventoryPartId: 'part-1',
    ...over,
  }
}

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

  // withTenant opens a transaction and declares the organisation before the
  // work. The stand-in hands back this same object, so `tx.x` and `db.x` are
  // one set of spies.
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)

  vi.mocked(db.inventoryPart.update).mockResolvedValue({ quantity: '5.0000' } as never)
  vi.mocked(db.purchaseOrderLine.findMany).mockResolvedValue([line()] as never)
  vi.mocked(db.purchaseOrder.update).mockResolvedValue({} as never)
})

function orderWith(lines: ReturnType<typeof line>[]) {
  vi.mocked(db.purchaseOrder.findFirst).mockResolvedValue({
    id: 'po-1',
    poNumber: 'PO-1042',
    status: 'sent',
    lines,
  } as never)
}

describe('receiveGoods', () => {
  it('refuses more than was ordered, and says the numbers', async () => {
    orderWith([line({ quantity: '10.0000', receivedQty: '0.0000' })])

    const result = await receiveGoods({
      purchaseOrderId: 'po-1',
      lines: [{ lineId: 'line-1', receivedQty: 1000 }],
    })

    expect(result.success).toBe(false)
    expect(result.error).toContain('10')
    expect(result.error).toContain('Engine oil 5W-30')
    expect(db.inventoryPart.update).not.toHaveBeenCalled()
    expect(db.stockMovement.create).not.toHaveBeenCalled()
  })

  it('counts what already arrived, not just this delivery', async () => {
    // 8 of 10 already in. Two more is fine; three is one too many.
    orderWith([line({ quantity: '10.0000', receivedQty: '8.0000' })])

    const tooMany = await receiveGoods({
      purchaseOrderId: 'po-1',
      lines: [{ lineId: 'line-1', receivedQty: 3 }],
    })
    expect(tooMany.success).toBe(false)
    expect(tooMany.error).toContain('8')
  })

  it('accepts an exact fractional fill that a float comparison would refuse', async () => {
    // 0.1 + 0.2 > 0.3 in IEEE-754. This is the case the guard must not break.
    orderWith([line({ quantity: '0.3000', receivedQty: '0.1000' })])
    vi.mocked(db.purchaseOrderLine.findMany).mockResolvedValue([
      line({ quantity: '0.3000', receivedQty: '0.3000' }),
    ] as never)

    const result = await receiveGoods({
      purchaseOrderId: 'po-1',
      lines: [{ lineId: 'line-1', receivedQty: 0.2 }],
    })

    expect(result.success, `refused an exact fill: ${result.error}`).toBe(true)
    expect(db.inventoryPart.update).toHaveBeenCalled()
  })

  it('lets Postgres add the received quantity rather than computing it here', async () => {
    orderWith([line({ quantity: '10.0000', receivedQty: '2.0000' })])

    await receiveGoods({
      purchaseOrderId: 'po-1',
      lines: [{ lineId: 'line-1', receivedQty: 3 }],
    })

    // An absolute value computed in JS would be `5`, and would also lose a
    // concurrent receipt that landed between the read and the write.
    expect(db.purchaseOrderLine.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { receivedQty: { increment: 3 } } })
    )
  })

  it('writes a stock movement carrying the quantity the database returned', async () => {
    orderWith([line({ quantity: '10.0000', receivedQty: '0.0000' })])
    vi.mocked(db.inventoryPart.update).mockResolvedValue({ quantity: '4.0000' } as never)

    await receiveGoods({
      purchaseOrderId: 'po-1',
      lines: [{ lineId: 'line-1', receivedQty: 4 }],
    })

    expect(db.stockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          delta: 4,
          quantityAfter: '4.0000',
          reason: 'purchase_order_receipt',
          organizationId: ORG,
        }),
      })
    )
  })

  it('closes the order only when every line is full', async () => {
    orderWith([line({ quantity: '10.0000', receivedQty: '0.0000' })])
    vi.mocked(db.purchaseOrderLine.findMany).mockResolvedValue([
      line({ id: 'line-1', quantity: '10.0000', receivedQty: '10.0000' }),
      line({ id: 'line-2', quantity: '5.0000', receivedQty: '2.0000' }),
    ] as never)

    const result = await receiveGoods({
      purchaseOrderId: 'po-1',
      lines: [{ lineId: 'line-1', receivedQty: 10 }],
    })

    expect(result.success).toBe(true)
    expect(db.purchaseOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'partial' }) })
    )
  })
})
