/**
 * An ordinary member must not be able to invite an administrator.
 *
 * `sendInvitation` guards itself with `requiredPermissions: [MANAGE SETTINGS]`
 * and a comment saying authorization is handled there. Two facts make that
 * insufficient:
 *
 *   1. `manage settings` is not offered anywhere in the role editor -- the
 *      Settings group exposes only View and Edit -- so no custom role can hold
 *      it. The check can only ever be satisfied by owner, admin, an isAdmin
 *      role, or the UNASSIGNED_MEMBER_ACCESS fail-open.
 *   2. That fail-open is the default state: a member with no custom role
 *      assigned passes every permission check.
 *
 * So a plain member could call this action directly -- server actions are HTTP
 * endpoints, not UI affordances -- with `role: 'admin'`, and the schema accepts
 * it. Accepting from a second account then makes them an administrator. That is
 * privilege escalation, and unlike the fail-open itself it persists after the
 * fail-open is closed.
 *
 * Its nine siblings in this directory all carry an explicit owner/admin check.
 * `teamActions.inviteMember` refuses `role === 'member'` outright. This one did
 * not.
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
vi.mock('@/lib/email', () => ({
  sendOrgMail: vi.fn().mockResolvedValue(undefined),
  getOrgFromAddress: vi.fn().mockResolvedValue('workshop@example.com'),
}))
vi.mock('@/lib/features', () => ({
  getFeatures: vi.fn().mockResolvedValue({ maxUsers: 10 }),
  FeatureGatedError: class FeatureGatedError extends Error {},
}))
vi.mock('@/lib/db', () => ({
  db: {
    user: { findUnique: vi.fn() },
    organizationMember: { findFirst: vi.fn(), count: vi.fn().mockResolvedValue(1) },
    teamInvitation: {
      count: vi.fn().mockResolvedValue(0),
      findFirst: vi.fn(),
      deleteMany: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
    },
  },
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { getFeatures } from '@/lib/features'
import { sendInvitation } from '@/features/team/Actions/sendInvitation'

const ORG = 'org-1'

/** Signed in, in the organisation, holding exactly the membership described. */
function signedInAs(membership: { role: string; roleId?: string | null; customRole?: unknown }) {
  vi.mocked(getCachedSession).mockResolvedValue({
    user: { id: 'user-1', email: 'mechanic@example.com' },
  } as never)
  vi.mocked(getCachedMembership).mockResolvedValue({
    organizationId: ORG,
    roleId: null,
    customRole: null,
    ...membership,
  } as never)
  vi.mocked(db.organizationMember.findFirst).mockResolvedValue({
    userId: 'user-1',
    organizationId: ORG,
    role: membership.role,
    organization: { id: ORG, name: 'Test Workshop' },
  } as never)
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(db.user.findUnique).mockResolvedValue({ isSuperAdmin: false } as never)
  vi.mocked(db.teamInvitation.findFirst).mockResolvedValue(null as never)
  vi.mocked(db.teamInvitation.count).mockResolvedValue(0 as never)
  vi.mocked(db.organizationMember.count).mockResolvedValue(1 as never)
  vi.mocked(getFeatures).mockResolvedValue({ maxUsers: 10 } as never)
  vi.mocked(db.teamInvitation.deleteMany).mockResolvedValue({ count: 0 } as never)
  vi.mocked(db.teamInvitation.create).mockResolvedValue({
    id: 'inv-1',
    email: 'accomplice@example.com',
    role: 'admin',
    token: 'tok',
  } as never)
})

describe('sendInvitation authorization', () => {
  it('refuses a member with no custom role', async () => {
    // The escalation path: this was the default state of a new member, and
    // UNASSIGNED_MEMBER_ACCESS used to let them past every permission check,
    // leaving only the in-function guard. It is now 'none', so the permission
    // check refuses them first -- the guard stays as the second line.
    signedInAs({ role: 'member', roleId: null, customRole: null })

    const result = await sendInvitation({ email: 'accomplice@example.com', role: 'admin' })

    expect(result.success).toBe(false)
    expect(result.code).toBe('AUTHORIZATION_ERROR')
    expect(db.teamInvitation.create).not.toHaveBeenCalled()
  })

  it('refuses a member holding a custom role', async () => {
    signedInAs({
      role: 'member',
      roleId: 'role-1',
      customRole: { isAdmin: false, permissions: [{ action: 'read', subject: 'settings' }] },
    })

    const result = await sendInvitation({ email: 'someone@example.com', role: 'member' })

    expect(result.success).toBe(false)
    // The code, not just the flag. `success: false` is also what a thrown
    // TypeError produces, and this test passed against exactly that when
    // withAuth gained a call the audit mock did not export.
    expect(result.code).toBe('AUTHORIZATION_ERROR')
    expect(db.teamInvitation.create).not.toHaveBeenCalled()
  })

  it('allows an owner', async () => {
    signedInAs({ role: 'owner' })
    const result = await sendInvitation({ email: 'colleague@example.com', role: 'member' })
    expect(result.success).toBe(true)
    expect(db.teamInvitation.create).toHaveBeenCalled()
  })

  it('allows an admin', async () => {
    signedInAs({ role: 'admin' })
    const result = await sendInvitation({ email: 'colleague@example.com', role: 'member' })
    expect(result.success).toBe(true)
  })

  it('refuses a plain member', async () => {
    signedInAs({ role: 'member', roleId: null, customRole: null })
    const result = await sendInvitation({ email: 'x@example.com', role: 'member' })
    expect(result.success).toBe(false)
    expect(result.code).toBe('AUTHORIZATION_ERROR')
  })
})
