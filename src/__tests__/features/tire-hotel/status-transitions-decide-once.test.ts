/**
 * A tire set changes state once, however many people press the button.
 *
 * Each transition read the set, refused the wrong status, wrote its movement
 * rows, and set the new status at the end. Being inside a transaction does not
 * settle that: under READ COMMITTED two transactions both read `stored` and
 * both proceed, so a double-clicked check-out writes two `check_out` movements,
 * and two check-ins into a location with one slot left both pass the capacity
 * check.
 *
 * The expected prior status is now part of the update's WHERE. Postgres takes a
 * row lock and re-evaluates the condition after acquiring it, so the second
 * transaction matches nothing, raises, and rolls back -- taking its movement
 * and measurement rows with it. That rollback is the point: the movement
 * history is the audit trail for a service the workshop bills for.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn(async () => undefined),
  logAuditAfterResponse: vi.fn(),
}))
// The action is gated on the tire-hotel feature, which reads settings. Mocked
// so a missing table cannot make these pass by failing before the transaction.
vi.mock('@/features/tire-hotel/Lib/tireHotelSettings', () => ({
  requireTireHotel: vi.fn(async () => undefined),
  TireHotelDisabledError: class extends Error {},
}))
vi.mock('@/lib/db', () => ({
  db: {
    user: { findUnique: vi.fn() },
    appSetting: { findMany: vi.fn(async () => []) },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { checkOutTireSet } from '@/features/tire-hotel/Actions/tireSetActions'
import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'

const ORG = 'org-1'
const SET = 'set-1'

function transactionClient(update: ReturnType<typeof vi.fn>) {
  return {
    // Spread first: withTenant wraps the whole action now, so the settings read
    // and the tenant declaration run through this client too, not just the
    // writes this helper was written for.
    ...db,
    tireSet: {
      findFirst: vi.fn(async () => ({
        id: SET,
        reference: 'REF-1',
        status: 'stored',
        location: { id: 'loc-1', code: 'A1' },
      })),
      update,
    },
    tireMovement: { create: vi.fn(async () => ({ id: 'mov-1' })) },
    tireMeasurement: { createMany: vi.fn() },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getCachedSession).mockResolvedValue({ user: { id: 'user-1' } } as never)
  vi.mocked(getCachedMembership).mockResolvedValue({
    userId: 'user-1',
    organizationId: ORG,
    role: 'owner',
    roleId: null,
  } as never)
  vi.mocked(db.user.findUnique).mockResolvedValue({ id: 'user-1', isSuperAdmin: false } as never)
})

describe('checkOutTireSet', () => {
  it('makes the set being in storage part of the update, not just a prior check', async () => {
    const update = vi.fn(async () => ({ id: SET, reference: 'REF-1', status: 'released' }))
    vi.mocked(db.$transaction).mockImplementation((async (fn: (tx: unknown) => unknown) =>
      fn(transactionClient(update))) as never)

    await checkOutTireSet({ id: SET })

    expect(
      update,
      'an update by id alone lets a second check-out write a second movement'
    ).toHaveBeenCalledWith(expect.objectContaining({ where: { id: SET, status: 'stored' } }))
  })

  it('fails the whole transaction when the set was checked out first', async () => {
    // Prisma raises when the conditional update matches nothing. The movement
    // rows written earlier in the transaction go with it.
    const update = vi.fn(async () => {
      throw Object.assign(new Error('Record to update not found.'), { code: 'P2025' })
    })
    vi.mocked(db.$transaction).mockImplementation((async (fn: (tx: unknown) => unknown) =>
      fn(transactionClient(update))) as never)

    const result = await checkOutTireSet({ id: SET })

    // Naming the failure: `success: false` alone is satisfied by any crash on
    // the way in, which is exactly how the first draft of this test passed
    // while the action never reached the transaction at all.
    expect(update, 'the transition must have been attempted').toHaveBeenCalled()
    // Naming the failure, not just its shape. `success: false` alone is
    // satisfied by any crash on the way in -- which is how the first draft of
    // this test passed while the action never reached the transaction at all.
    expect(result).toMatchObject({
      success: false,
      code: 'NOT_FOUND',
      error: 'That record no longer exists.',
    })
  })
})

describe('every tire set status transition', () => {
  // Four of them, and the guard is one clause that is easy to drop while
  // editing the block around it.
  const source = readFileSync(
    join(process.cwd(), 'src/features/tire-hotel/Actions/tireSetActions.ts'),
    'utf8'
  )

  it('carries the expected prior status into its update', () => {
    const updates = source.match(/tx\.tireSet\.update\(\{[\s\S]{0,400}?where: \{[^}]*\}/g) ?? []
    const byIdAlone = updates.filter((u) => /where: \{ id: (?:set\.id|id) \}/.test(u))

    expect(updates.length, 'the sweep found no tireSet updates to check').toBeGreaterThanOrEqual(4)
    expect(
      byIdAlone,
      'a tireSet update keyed on id alone decides its status outside the row lock'
    ).toEqual([])
  })
})
