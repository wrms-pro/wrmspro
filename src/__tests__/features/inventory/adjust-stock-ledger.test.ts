/**
 * A manual stock adjustment is recorded in the movement ledger.
 *
 * `StockMovement` carries a signed `delta` and a running `quantityAfter`, so
 * the ledger can be replayed and reconciled against the shelf. The Phase 0
 * audit called it "genuinely well designed" and said requirement 11 was largely
 * met -- which holds only if every change to `quantity` writes one.
 *
 * `adjustInventoryStock` did not. The one action whose entire purpose is
 * adjusting stock -- a stocktake correction, damage, a miscount -- changed
 * `quantity` and left no trace, so the ledger silently stopped describing the
 * shelf, and every later `quantityAfter` was computed from a balance the
 * history could not explain.
 *
 * `recordAbsoluteStockChange` was already there for exactly this. Its own
 * comment says "a manual edit on the inventory screen, or a bulk markup run",
 * and `manual_adjustment` is in the reason enum. It had no callers.
 *
 * Both the helper and the action are pre-existing upstream code.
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
vi.mock('@/features/inventory/Lib/onInventoryChanged', () => ({ onInventoryChanged: vi.fn() }))
vi.mock('@/lib/db', () => ({
  db: {
    user: { findUnique: vi.fn() },
    inventoryPart: { findFirst: vi.fn(), updateMany: vi.fn() },
    stockMovement: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { adjustInventoryStock } from '@/features/inventory/Actions/inventoryActions'

const ORG = 'org-1'

/**
 * A transaction whose `$queryRaw` behaves like the real UPDATE ... FROM:
 * it reports the new quantity and the delta against the previous one.
 */
function transactionOn(startingQuantity: number) {
  const movement = vi.fn().mockResolvedValue({})
  const queryRaw = vi.fn()
  const tx = {
    inventoryPart: {
      findFirst: vi.fn().mockResolvedValue({ id: 'part-1', quantity: startingQuantity }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    stockMovement: { create: movement },
    $queryRaw: queryRaw,
    // The adjustment now runs through withTenant, which declares the
    // organisation to Postgres before the work. The assertions below are about
    // the ledger entry and about read and write sharing one transaction, and
    // neither changes because a SET LOCAL precedes them.
    $executeRaw: vi.fn().mockResolvedValue(1),
  }
  queryRaw.mockImplementation(async (_strings: unknown, newQuantity: number) => [
    { quantity: newQuantity, delta: newQuantity - startingQuantity },
  ])
  return { tx, movement, queryRaw }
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
})

describe('adjustInventoryStock', () => {
  it('writes a movement for the adjustment', async () => {
    const { tx, movement } = transactionOn(10)
    vi.mocked(db.$transaction).mockImplementation(async (fn: any) => fn(tx))

    const result = await adjustInventoryStock({ id: 'part-1', adjustment: -3 })

    expect(result.success).toBe(true)
    expect(movement, 'the adjustment left no trace in the ledger').toHaveBeenCalled()

    const written = movement.mock.calls[0][0].data
    expect(written.delta).toBe(-3)
    expect(written.quantityAfter).toBe(7)
    expect(written.reason).toBe('manual_adjustment')
    expect(written.userId).toBe('user-1')
  })

  it('records who made it', async () => {
    // A stocktake correction with no attributable person is barely a ledger.
    const { tx, movement } = transactionOn(4)
    vi.mocked(db.$transaction).mockImplementation(async (fn: any) => fn(tx))
    await adjustInventoryStock({ id: 'part-1', adjustment: 6 })
    expect(movement.mock.calls[0][0].data.userId).toBe('user-1')
  })

  it('refuses to take stock below zero, and writes nothing', async () => {
    const { tx, movement } = transactionOn(2)
    vi.mocked(db.$transaction).mockImplementation(async (fn: any) => fn(tx))

    const result = await adjustInventoryStock({ id: 'part-1', adjustment: -5 })

    expect(result.success).toBe(false)
    expect(movement).not.toHaveBeenCalled()
  })

  it('adds fractional quantities exactly', async () => {
    // Stock has been DOUBLE PRECISION since the fractional-units migration, so
    // a litre-priced part can hold 0.1. 0.1 + 0.2 is not 0.3 as a float.
    expect(0.1 + 0.2).not.toBe(0.3)

    const { tx, queryRaw } = transactionOn(0.1)
    vi.mocked(db.$transaction).mockImplementation(async (fn: any) => fn(tx))

    await adjustInventoryStock({ id: 'part-1', adjustment: 0.2 })

    // The new absolute quantity is the second template parameter.
    expect(queryRaw.mock.calls[0][1]).toBe(0.3)
  })

  it('does the read and the write in one transaction', async () => {
    // Without one, two adjustments racing both read the same starting quantity
    // and the second overwrites the first.
    const { tx } = transactionOn(10)
    let insideTransaction = false
    vi.mocked(db.$transaction).mockImplementation(async (fn: any) => {
      insideTransaction = true
      const out = await fn(tx)
      insideTransaction = false
      return out
    })

    tx.inventoryPart.findFirst.mockImplementation(async () => {
      expect(insideTransaction, 'the read happened outside the transaction').toBe(true)
      return { id: 'part-1', quantity: 10 }
    })

    await adjustInventoryStock({ id: 'part-1', adjustment: 1 })
    expect(tx.inventoryPart.findFirst).toHaveBeenCalled()
  })
})
