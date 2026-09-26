import { getCachedMembership } from '@/lib/cached-session'
import { PermissionAction, PermissionSubject, resolveAuthorization } from '@/lib/permissions'

/**
 * The subjects this user is allowed to read.
 *
 * Owners, admins and super admins read everything. Everyone else gets exactly
 * what `resolveAuthorization` -- the rule every action enforces -- would let
 * them read: a role marked admin reads everything, a custom role reads what it
 * grants, and a member with no role reads nothing (UNASSIGNED_MEMBER_ACCESS).
 * Deciding it here separately is how the sidebar and search once disagreed
 * with the actions behind them.
 *
 * Extracted from the authenticated layout, which computed exactly this to
 * decide sidebar visibility. Global search needs the same answer: a palette
 * that queries every table and then hands back rows the user may not read is
 * a leak, and one gated on a single unrelated subject (it was DASHBOARD) goes
 * silently empty for anyone who happens not to hold it.
 */
export async function readableSubjects(userId: string, role: string): Promise<Set<string>> {
  const all = Object.values(PermissionSubject)
  const isOwnerOrAdmin = role === 'owner' || role === 'admin' || role === 'super_admin'
  if (isOwnerOrAdmin) return new Set(all)

  const membership = await getCachedMembership(userId)
  return new Set(
    all.filter(
      (subject) =>
        resolveAuthorization(membership, [{ action: PermissionAction.READ, subject }]).allowed
    )
  )
}
