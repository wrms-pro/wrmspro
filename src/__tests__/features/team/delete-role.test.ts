/**
 * Deleting a role must not widen anyone's access.
 *
 * Role.onDelete is SetNull, so deleting a role nulls roleId on every member who
 * held it -- and a member with no role passes every permission check
 * (UNASSIGNED_MEMBER_ACCESS). Deleting a "Mechanic" role therefore granted every
 * mechanic unrestricted access, silently, with nothing in the audit log to say
 * it had happened.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/demo', () => ({ demoGuard: vi.fn(), isDemoMode: false }))
vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn().mockResolvedValue(undefined),
  logAuditAfterResponse: vi.fn(),
}))
vi.mock('@/lib/db', () => ({
  db: {
    user: { findUnique: vi.fn() },
    role: { findFirst: vi.fn(), delete: vi.fn() },
    organizationMember: { count: vi.fn() },
    // Every action here runs inside a tenant transaction now.
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { deleteRole } from '@/features/team/Actions/deleteRole'

const ORG = 'org-1'

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  vi.mocked(getCachedSession).mockResolvedValue({
    user: { id: 'user-1', email: 'owner@example.com' },
  } as any)
  vi.mocked(getCachedMembership).mockResolvedValue({
    organizationId: ORG,
    role: 'owner',
    roleId: null,
    customRole: null,
  } as any)
  vi.mocked(db.user.findUnique).mockResolvedValue({ isSuperAdmin: false } as any)
  vi.mocked(db.role.findFirst).mockResolvedValue({
    id: 'role-mechanic',
    name: 'Mechanic',
    organizationId: ORG,
  } as any)
})

describe('deleteRole', () => {
  it('refuses while members still hold the role', async () => {
    vi.mocked(db.organizationMember.count).mockResolvedValue(3)

    const result = await deleteRole('role-mechanic')

    expect(result.success).toBe(false)
    expect(result.error).toContain('3 members')
    expect(vi.mocked(db.role.delete)).not.toHaveBeenCalled()
  })

  it('says "member" rather than "members" for a single holder', async () => {
    vi.mocked(db.organizationMember.count).mockResolvedValue(1)

    const result = await deleteRole('role-mechanic')

    expect(result.error).toContain('1 member.')
  })

  it('counts only holders inside the caller organisation', async () => {
    vi.mocked(db.organizationMember.count).mockResolvedValue(0)

    await deleteRole('role-mechanic')

    expect(vi.mocked(db.organizationMember.count)).toHaveBeenCalledWith({
      where: { roleId: 'role-mechanic', organizationId: ORG },
    })
  })

  it('deletes an unassigned role', async () => {
    vi.mocked(db.organizationMember.count).mockResolvedValue(0)
    vi.mocked(db.role.delete).mockResolvedValue({ id: 'role-mechanic' } as any)

    const result = await deleteRole('role-mechanic')

    expect(result.success).toBe(true)
    expect(vi.mocked(db.role.delete)).toHaveBeenCalledWith({ where: { id: 'role-mechanic' } })
  })

  it('will not delete a role belonging to another organisation', async () => {
    vi.mocked(db.role.findFirst).mockResolvedValue(null)

    const result = await deleteRole('role-from-other-org')

    expect(result.success).toBe(false)
    expect(vi.mocked(db.role.delete)).not.toHaveBeenCalled()
    // The ownership check must come first: no counting, no deleting.
    expect(vi.mocked(db.organizationMember.count)).not.toHaveBeenCalled()
  })
})
