/**
 * Revoking access takes effect on the next request, not in five minutes.
 *
 * The Phase 0 risk register carries R12 as "5-min session cache delays
 * revocation", mitigated by "explicit invalidation on role change". Measured
 * against the code, the first half is wrong and the second is therefore
 * unnecessary:
 *
 *   - `getCachedMembership` is React `cache()`, which is per-request. The
 *     role, the roleId and every permission row are read from the database on
 *     each server action.
 *   - `isSuperAdmin` comes from `getCachedUserFlags`, which is also React
 *     `cache()` and so per-request: shared between the actions one render
 *     runs, re-read on the next request.
 *   - Better Auth's `cookieCache` (`maxAge: 5 * 60`) caches the *session* — who
 *     is asking — not what they may do.
 *
 * So unticking a permission, deleting a role, or removing someone from the
 * organisation is effective immediately. What the cookie cache genuinely
 * delays is narrower and is recorded in docs/operations/known-limits.md.
 *
 * These tests exist because that property is easy to lose and impossible to
 * notice. Wrapping `resolveAuthorization` in a memo, giving
 * `getCachedMembership` a TTL, or caching the permission rows "for
 * performance" would each reintroduce exactly the window R12 feared, and every
 * existing test would still pass: they call an action once.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))
vi.mock('@/lib/db', () => ({
  db: { user: { findUnique: vi.fn() } },
}))
vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn().mockResolvedValue(undefined),
  logAuditAfterResponse: vi.fn(),
}))

import { withAuth } from '@/lib/with-auth'
import { getCachedSession, getCachedMembership } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'

const SESSION = { user: { id: 'user-1', email: 'mechanic@example.com' } }
const NEEDS_INVENTORY_EDIT = {
  requiredPermissions: [
    { action: PermissionAction.UPDATE, subject: PermissionSubject.INVENTORY },
  ],
}

/** A member of org-1 whose custom role grants exactly these. */
const withPermissions = (permissions: { action: string; subject: string }[]) => ({
  organizationId: 'org-1',
  role: 'member',
  roleId: 'role-1',
  customRole: { isAdmin: false, permissions },
})

const CAN_EDIT = withPermissions([
  { action: PermissionAction.UPDATE, subject: PermissionSubject.INVENTORY },
])
const CAN_ONLY_READ = withPermissions([
  { action: PermissionAction.READ, subject: PermissionSubject.INVENTORY },
])

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getCachedSession).mockResolvedValue(SESSION as never)
  vi.mocked(db.user.findUnique).mockResolvedValue({ isSuperAdmin: false } as never)
})

describe('a permission taken away', () => {
  it('is gone on the very next call', async () => {
    // Two calls, the role edited between them -- which is what "an
    // administrator unticked a box" looks like from the server's side.
    vi.mocked(getCachedMembership).mockResolvedValueOnce(CAN_EDIT as never)
    const before = await withAuth(async () => 'ok', NEEDS_INVENTORY_EDIT)
    expect(before.success).toBe(true)

    vi.mocked(getCachedMembership).mockResolvedValueOnce(CAN_ONLY_READ as never)
    const after = await withAuth(async () => 'ok', NEEDS_INVENTORY_EDIT)

    expect(after.success, 'the decision was cached across calls').toBe(false)
  })

  it('is re-read rather than remembered, even when nothing changed', async () => {
    vi.mocked(getCachedMembership).mockResolvedValue(CAN_EDIT as never)

    await withAuth(async () => 'ok', NEEDS_INVENTORY_EDIT)
    await withAuth(async () => 'ok', NEEDS_INVENTORY_EDIT)

    expect(vi.mocked(getCachedMembership)).toHaveBeenCalledTimes(2)
  })
})

describe('super-admin status', () => {
  it('is read from the database on every call, not taken from the session', async () => {
    // The session cookie can be up to five minutes old. `isSuperAdmin` is the
    // one flag where five minutes of staleness would be an escalation, so it
    // is deliberately not read from there.
    vi.mocked(getCachedMembership).mockResolvedValue(CAN_ONLY_READ as never)

    await withAuth(async () => 'ok', NEEDS_INVENTORY_EDIT)
    await withAuth(async () => 'ok', NEEDS_INVENTORY_EDIT)

    expect(vi.mocked(db.user.findUnique)).toHaveBeenCalledTimes(2)
  })

  it('stops applying as soon as the flag is cleared', async () => {
    vi.mocked(getCachedMembership).mockResolvedValue(CAN_ONLY_READ as never)

    vi.mocked(db.user.findUnique).mockResolvedValueOnce({ isSuperAdmin: true } as never)
    expect((await withAuth(async () => 'ok', NEEDS_INVENTORY_EDIT)).success).toBe(true)

    vi.mocked(db.user.findUnique).mockResolvedValueOnce({ isSuperAdmin: false } as never)
    expect((await withAuth(async () => 'ok', NEEDS_INVENTORY_EDIT)).success).toBe(false)
  })
})

describe('removal from the organisation', () => {
  it('locks the account out immediately, whatever the session cookie says', async () => {
    // The cookie still names a valid user; the membership is what is gone.
    vi.mocked(getCachedMembership).mockResolvedValue(null)

    const result = await withAuth(async () => 'ok', NEEDS_INVENTORY_EDIT)

    expect(result).toMatchObject({ success: false, error: 'No organization found' })
  })
})
