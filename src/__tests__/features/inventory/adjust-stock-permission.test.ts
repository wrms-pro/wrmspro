/**
 * Adjusting stock is a different power from editing a part.
 *
 * The Phase 0 audit listed `inventory.adjust` among the verbs the permission
 * vocabulary needed and did not have. Until it existed, writing off stock and
 * renaming a part were both `update inventory` — so a role created to let
 * someone tidy up part descriptions also let them make an asset disappear, and
 * there was no tick to withhold.
 *
 * Two claims are worth holding down, and the second is the one a refactor
 * would quietly break:
 *
 *   1. A role with `update` but not `adjust` cannot adjust stock.
 *   2. A role with `adjust` but not `update` **can** — because the migration
 *      grants `adjust` alongside `update` and an administrator's next move is
 *      to untick one of them. If `adjustInventoryStock` still asked for
 *      `update` as well, unticking `update` would take the adjust ability with
 *      it and the separation would exist only on the role editor screen.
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
    $executeRaw: vi.fn(),
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { PermissionAction, PermissionSubject, permissionGroups } from '@/lib/permissions'
import { adjustInventoryStock } from '@/features/inventory/Actions/inventoryActions'

const ORG = 'org-1'

/** A member whose custom role grants exactly these permissions. */
function signedInWith(permissions: { action: string; subject: string }[]) {
  vi.mocked(getCachedSession).mockResolvedValue({
    user: { id: 'user-1', email: 'mechanic@example.com' },
  } as never)
  vi.mocked(getCachedMembership).mockResolvedValue({
    organizationId: ORG,
    role: 'member',
    roleId: 'role-1',
    customRole: { isAdmin: false, permissions },
  } as never)
  vi.mocked(db.user.findUnique).mockResolvedValue({ isSuperAdmin: false } as never)
}

/** A transaction that answers the adjustment as Postgres would. */
function transactionOn(startingQuantity: number) {
  const movement = vi.fn().mockResolvedValue({})
  const queryRaw = vi.fn(async (_strings: unknown, newQuantity: number) => [
    { quantity: newQuantity, delta: newQuantity - startingQuantity },
  ])
  return {
    tx: {
      inventoryPart: {
        findFirst: vi.fn().mockResolvedValue({ id: 'part-1', quantity: startingQuantity }),
      },
      stockMovement: { create: movement },
      $queryRaw: queryRaw,
      $executeRaw: vi.fn().mockResolvedValue(1),
    },
    movement,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('adjustInventoryStock — permission', () => {
  it('refuses a role that can edit parts but not adjust them', async () => {
    signedInWith([{ action: PermissionAction.UPDATE, subject: PermissionSubject.INVENTORY }])
    const { tx, movement } = transactionOn(10)
    vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
      fn(tx)) as never)

    const result = await adjustInventoryStock({ id: 'part-1', adjustment: -10 })

    expect(result.success).toBe(false)
    expect(movement, 'stock moved without the adjust permission').not.toHaveBeenCalled()
  })

  it('allows a role granted adjust but not update', async () => {
    // The whole point of splitting them. An administrator who unticks "Edit"
    // for a stocktaker must not lose the stocktake.
    signedInWith([{ action: PermissionAction.ADJUST, subject: PermissionSubject.INVENTORY }])
    const { tx, movement } = transactionOn(10)
    vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
      fn(tx)) as never)

    const result = await adjustInventoryStock({ id: 'part-1', adjustment: -3 })

    expect(result.success).toBe(true)
    expect(movement).toHaveBeenCalled()
  })
})

describe('the role editor offers the tick', () => {
  it('lists Adjust stock under Inventory', () => {
    // A permission the server enforces and the role editor never renders is a
    // permission nobody can grant -- which, with the migration granting it to
    // existing roles, would look like it worked until the first new role.
    const inventory = permissionGroups.find((g) => g.subject === PermissionSubject.INVENTORY)
    expect(inventory?.permissions.map((p) => p.action)).toContain(PermissionAction.ADJUST)
  })
})
