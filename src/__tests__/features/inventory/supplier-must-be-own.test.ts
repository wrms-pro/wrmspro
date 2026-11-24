/**
 * A part can only be linked to one of the workshop's own suppliers.
 *
 * The supplier id comes from the client. The foreign key proves only that the
 * supplier exists somewhere, so without this check a part could point at
 * another workshop's supplier and print its name on this one's paperwork.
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
    supplier: { findFirst: vi.fn() },
    inventoryPart: { findFirst: vi.fn(), updateMany: vi.fn(), create: vi.fn() },
    storedImage: { findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
    stockMovement: { create: vi.fn() },
    $executeRaw: vi.fn(),
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import {
  createInventoryPart,
  updateInventoryPart,
} from '@/features/inventory/Actions/inventoryActions'

const ORG = 'org-1'

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getCachedSession).mockResolvedValue({
    user: { id: 'user-1', email: 'o@example.com' },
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
  vi.mocked(db.storedImage.findMany).mockResolvedValue([] as never)
})

describe('supplier ownership on inventory parts', () => {
  it("refuses to create a part linked to another workshop's supplier", async () => {
    vi.mocked(db.supplier.findFirst).mockResolvedValue(null)
    const result = await createInventoryPart({ name: 'Filter', supplierId: 'foreign-supplier' })
    expect(result).toMatchObject({ success: false, error: 'Supplier not found' })
    expect(db.inventoryPart.create).not.toHaveBeenCalled()
    expect(db.supplier.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'foreign-supplier', organizationId: ORG } })
    )
  })

  it("refuses to move a part to another workshop's supplier", async () => {
    vi.mocked(db.supplier.findFirst).mockResolvedValue(null)
    const result = await updateInventoryPart({ id: 'part-1', supplierId: 'foreign-supplier' })
    expect(result).toMatchObject({ success: false, error: 'Supplier not found' })
    expect(db.inventoryPart.updateMany).not.toHaveBeenCalled()
  })

  it('allows its own supplier, and clearing the supplier', async () => {
    vi.mocked(db.supplier.findFirst).mockResolvedValue({ id: 'own-supplier' } as never)
    expect(await updateInventoryPart({ id: 'part-1', supplierId: 'own-supplier' })).toMatchObject({
      success: true,
    })
    expect(await updateInventoryPart({ id: 'part-1', supplierId: null })).toMatchObject({
      success: true,
    })
  })
})
