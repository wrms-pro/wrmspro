/**
 * Reading the audit trail requires settings access.
 *
 * The sidebar has always listed the audit log under `subject: 'settings'` and
 * hides it from anyone without that. The server never checked, so the
 * restriction was a rendering decision -- and server actions are endpoints, not
 * rendering. Any member could call `getAuditLogsPaginated` directly and read
 * every recorded action in the organisation, each with the IP address and user
 * agent attached, including colleagues' failed logins and permission denials.
 *
 * Both call sites already handle a refusal: the dashboard falls back to an
 * empty activity list, and the audit page renders a message. So this narrows
 * what is disclosed without breaking either screen.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))
vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn().mockResolvedValue(undefined),
  logAuditAfterResponse: vi.fn(),
}))
vi.mock('@/lib/db', () => ({
  db: {
    user: { findUnique: vi.fn() },
    auditLog: { findMany: vi.fn(), count: vi.fn(), findFirst: vi.fn() },
    // The read runs inside withTenant now, which declares the organisation to
    // Postgres before touching anything. Both halves are needed: the statement,
    // and a transaction that hands the callback a client. It hands back this
    // same object, so `tx.x` and `db.x` stay one set of spies.
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { getRecentAuditLogs } from '@/features/audit/Actions/auditActions'

function signedInAs(membership: { role: string; roleId?: string | null; customRole?: unknown }) {
  vi.mocked(getCachedSession).mockResolvedValue({
    user: { id: 'user-1', email: 'staff@example.com' },
  } as never)
  vi.mocked(getCachedMembership).mockResolvedValue({
    organizationId: 'org-1',
    roleId: null,
    customRole: null,
    ...membership,
  } as never)
}

beforeEach(() => {
  vi.resetAllMocks()
  // After the reset, never before it -- a reset wipes implementations set
  // earlier and the failure then reads as Prisma misbehaving.
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  vi.mocked(db.user.findUnique).mockResolvedValue({ isSuperAdmin: false } as never)
  vi.mocked(db.auditLog.findMany).mockResolvedValue([] as never)
})

describe('getRecentAuditLogs', () => {
  it('refuses a member whose role does not include settings access', async () => {
    // A mechanic: given a role, and that role does not tick Settings.
    signedInAs({
      role: 'member',
      roleId: 'role-1',
      customRole: {
        isAdmin: false,
        permissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SERVICES }],
      },
    })

    const result = await getRecentAuditLogs(10)

    expect(result.success).toBe(false)
    expect(db.auditLog.findMany).not.toHaveBeenCalled()
  })

  it('allows a role that ticks Settings: View', async () => {
    // The same permission the sidebar uses to decide whether to show the link.
    signedInAs({
      role: 'member',
      roleId: 'role-1',
      customRole: {
        isAdmin: false,
        permissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
      },
    })

    const result = await getRecentAuditLogs(10)

    expect(result.success).toBe(true)
    expect(db.auditLog.findMany).toHaveBeenCalled()
  })

  it('allows an owner', async () => {
    signedInAs({ role: 'owner' })
    expect((await getRecentAuditLogs(10)).success).toBe(true)
  })

  it('scopes the read to the caller’s organisation', async () => {
    signedInAs({ role: 'owner' })
    await getRecentAuditLogs(10)
    expect(vi.mocked(db.auditLog.findMany).mock.calls[0][0]).toMatchObject({
      where: { organizationId: 'org-1' },
    })
  })
})
