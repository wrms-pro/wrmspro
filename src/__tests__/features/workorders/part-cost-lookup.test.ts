/**
 * Inventory costs are fetched once, not once per part line.
 *
 * `createServiceRecord` enriched each part with its inventory unit cost by
 * calling `findFirst` inside the loop, inside the transaction. A job with
 * twenty inventory-linked parts cost twenty round trips -- invisible on a demo
 * database, and worse every day a workshop uses the product. Same shape as
 * `getMaxOrganizations`, which called getFeatures() per organisation and was
 * collapsed in Phase 1.
 *
 * Two properties matter in the rewrite: the same costs are resolved, and the
 * read is still scoped to the caller's organisation. Dropping the
 * organizationId filter while collapsing the queries would turn a performance
 * fix into a tenancy leak.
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
vi.mock('@/features/inventory/Lib/reconcileStock', () => ({
  reconcileInventoryForParts: vi.fn(),
  recordAbsoluteStockChange: vi.fn(),
}))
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

const ORG = 'org-a'

function transaction() {
  const findMany = vi.fn().mockResolvedValue([
    { id: 'inv-1', unitCost: 10 },
    { id: 'inv-2', unitCost: 20 },
  ])
  const findFirst = vi.fn().mockResolvedValue(null)
  const createMany = vi.fn()
  const tx = {
    serviceRecord: {
      create: vi.fn().mockResolvedValue({ id: 'sr-1', invoiceNumber: 'INV-1', vehicleId: null }),
      findFirst: vi.fn().mockResolvedValue({
        discountType: null,
        discountValue: 0,
        taxRate: 0,
        taxInclusive: false,
      }),
      update: vi.fn().mockResolvedValue({ id: 'sr-1' }),
    },
    inventoryPart: { findMany, findFirst },
    servicePart: { createMany, findMany: vi.fn().mockResolvedValue([]) },
    serviceLabor: { createMany: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
    serviceAttachment: { createMany: vi.fn() },
    // createServiceRecord runs entirely inside the tenant transaction now, so
    // the stand-in answers the customer, settings and organisation reads it
    // used to make on the module client.
    customer: { findFirst: vi.fn().mockResolvedValue({ id: 'cust-a', taxExempt: false }) },
    vehicle: { findFirst: vi.fn().mockResolvedValue(null), update: vi.fn() },
    appSetting: { findMany: vi.fn().mockResolvedValue([]) },
    organization: { findUnique: vi.fn().mockResolvedValue({ name: 'Acme' }) },
    invoice: { findUnique: vi.fn().mockResolvedValue(null), update: vi.fn() },
    stockMovement: { createMany: vi.fn() },
    $executeRaw: vi.fn().mockResolvedValue(1),
  }
  return { tx, findMany, findFirst, createMany }
}

const threeParts = [
  { name: 'Filter', quantity: 1, unitPrice: 15, total: 15, inventoryPartId: 'inv-1' },
  { name: 'Oil', quantity: 2, unitPrice: 30, total: 60, inventoryPartId: 'inv-2' },
  { name: 'Rag', quantity: 1, unitPrice: 2, total: 2 },
]

const runTransaction = (tx: unknown) =>
  vi.mocked(db.$transaction).mockImplementation(async (fn: any) => fn(tx))

const create = (partItems: unknown[]) =>
  createServiceRecord({
    vehicleId: null,
    customerId: 'cust-a',
    title: 'Service',
    partItems,
    laborItems: [],
  })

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
  vi.mocked(db.customer.findFirst).mockResolvedValue({ id: 'cust-a', taxExempt: false } as never)
})

describe('createServiceRecord part costs', () => {
  it('reads inventory once, however many parts there are', async () => {
    const { tx, findMany, findFirst } = transaction()
    runTransaction(tx)

    await create(threeParts)

    expect(findMany, 'inventory was not read in one query').toHaveBeenCalledOnce()
    expect(findFirst, 'still querying per part line').not.toHaveBeenCalled()
  })

  it('scopes that read to the organisation', async () => {
    // The tenancy property. Collapsing the queries must not drop the filter.
    const { tx, findMany } = transaction()
    runTransaction(tx)

    await create(threeParts)

    expect(findMany.mock.calls[0][0]).toMatchObject({
      where: { organizationId: ORG, id: { in: ['inv-1', 'inv-2'] } },
    })
  })

  it('applies each part own cost', async () => {
    const { tx, createMany } = transaction()
    runTransaction(tx)

    await create(threeParts)

    const written = createMany.mock.calls[0][0].data
    // Costs resolved from inventory are written as exact digits rather than
    // doubles -- see columnFromMoney. Compared numerically so this asserts
    // the value, not the rendering.
    expect(
      written.map((p: { name: string; unitCost: string | number }) => [p.name, Number(p.unitCost)])
    ).toEqual([
      ['Filter', 10],
      ['Oil', 20],
      ['Rag', 0],
    ])
  })

  it('keeps the submitted cost when the part belongs to another workshop', async () => {
    // findMany returns nothing for an id scoped out by organizationId, and the
    // per-row lookup behaved the same way: the submitted cost stands.
    const { tx, createMany } = transaction()
    tx.inventoryPart.findMany.mockResolvedValue([])
    runTransaction(tx)

    await create([
      {
        name: 'Filter',
        quantity: 1,
        unitPrice: 15,
        total: 15,
        unitCost: 7,
        inventoryPartId: 'inv-other-org',
      },
    ])

    expect(createMany.mock.calls[0][0].data[0].unitCost).toBe(7)
  })

  it('does not query at all when no part is linked to inventory', async () => {
    const { tx, findMany } = transaction()
    runTransaction(tx)

    await create([{ name: 'Rag', quantity: 1, unitPrice: 2, total: 2 }])

    expect(findMany).not.toHaveBeenCalled()
  })
})
