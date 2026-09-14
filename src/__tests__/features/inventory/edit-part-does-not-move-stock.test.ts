/**
 * Editing a part must not change what is on the shelf.
 *
 * `adjustInventoryStock` was fixed to write a `StockMovement` for every change
 * it makes — see `adjust-stock-ledger.test.ts`, and the comment in the action
 * explaining why a stock change with no ledger row makes every later
 * `quantityAfter` a balance the history cannot account for.
 *
 * The same hole was left open one function above it. `updateInventoryPart`
 * takes `createInventoryPartSchema.partial()`, which includes `quantity`, and
 * spreads it straight into `inventoryPart.updateMany`. No movement row, no
 * delta, no reason, no actor.
 *
 * And it is not a theoretical endpoint-only risk: `InventoryPartForm` sends
 * `quantity` on **every** save, from a `defaultValue` captured when the dialog
 * opened. So the failure is ordinary use, not abuse —
 *
 *   1. The dialog opens on "Oil filter", quantity 12.
 *   2. A job consumes 3 while it is open. Quantity is 9; the ledger says -3.
 *   3. Someone fixes a typo in the description and saves.
 *   4. Quantity goes back to 12. The three filters reappear on the shelf, the
 *      ledger still says 9, and nothing anywhere disagrees out loud.
 *
 * The fix is not to make the blind write write a ledger row — that would
 * faithfully record a stock change nobody asked for. Stock moves through the
 * action whose purpose that is, in deltas, so a concurrent movement survives.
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
    storedImage: { findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
    stockMovement: { create: vi.fn() },
    $executeRaw: vi.fn(),
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { updateInventoryPart } from '@/features/inventory/Actions/inventoryActions'

const ORG = 'org-1'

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
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  vi.mocked(db.inventoryPart.findFirst).mockResolvedValue({ id: 'part-1' } as never)
  vi.mocked(db.inventoryPart.updateMany).mockResolvedValue({ count: 1 } as never)
  // `gallery` carries a `.default([])` that survives `.partial()`, so the
  // gallery branch runs on every edit whether or not the caller sent one.
  vi.mocked(db.storedImage.findMany).mockResolvedValue([] as never)
  vi.mocked(db.storedImage.deleteMany).mockResolvedValue({ count: 0 } as never)
  vi.mocked(db.storedImage.createMany).mockResolvedValue({ count: 0 } as never)
})

/**
 * Every `data` block the edit wrote to `inventory_parts`.
 *
 * There is more than one: the gallery branch writes `imageUrl` separately from
 * the field update. Asserting on `calls[0]` would inspect whichever happened to
 * be first and pass for the wrong reason — the `imageUrl` write has never
 * carried a quantity.
 */
function partWrites(): Record<string, unknown>[] {
  return vi
    .mocked(db.inventoryPart.updateMany)
    .mock.calls.map((call) => (call[0] as { data: Record<string, unknown> }).data)
}

describe('updateInventoryPart', () => {
  it('ignores a quantity sent with an edit', async () => {
    const result = await updateInventoryPart({
      id: 'part-1',
      name: 'Oil filter',
      description: 'now with a typo fixed',
      // What the form sends on every save: the number that was on screen when
      // the dialog opened, which is not a request to change anything.
      quantity: 12,
    })

    expect(result.success).toBe(true)

    const wroteQuantity = partWrites().filter((data) => Object.hasOwn(data, 'quantity'))
    expect(
      wroteQuantity,
      'an edit wrote the quantity column directly, with no movement row'
    ).toEqual([])
  })

  it('writes no stock movement, because it moves no stock', async () => {
    await updateInventoryPart({ id: 'part-1', name: 'Oil filter', quantity: 999 })

    expect(vi.mocked(db.stockMovement.create)).not.toHaveBeenCalled()
    expect(vi.mocked(db.$queryRaw)).not.toHaveBeenCalled()
  })

  it('still updates the fields an edit is for', async () => {
    await updateInventoryPart({
      id: 'part-1',
      name: 'Oil filter',
      sellPrice: 24.5,
      minQuantity: 4,
      quantity: 12,
    })

    const fields = partWrites().find((data) => Object.hasOwn(data, 'name'))
    expect(fields, 'the edit wrote no field update at all').toBeDefined()
    expect(fields?.name).toBe('Oil filter')
    expect(fields?.sellPrice).toBe(24.5)
    // minQuantity is the reorder point, not stock on hand -- it is a setting
    // about the part and an edit is exactly where it belongs.
    expect(fields?.minQuantity).toBe(4)
  })
})
