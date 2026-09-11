import { getCachedMembership } from '@/lib/cached-session'
import { PermissionAction, PermissionSubject, hasPermission } from '@/lib/permissions'

/**
 * The subjects this user is allowed to read.
 *
 * Owners, admins and super admins read everything. A member with no custom
 * role also reads everything -- that is the existing default and changing it
 * here would silently lock people out. Only a member holding a custom role is
 * narrowed to what that role grants.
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
  if (!membership?.roleId) return new Set(all)

  const permissions = membership.customRole?.permissions ?? []
  return new Set(
    all.filter((subject) =>
      hasPermission(permissions, {
        action: PermissionAction.READ,
        subject: subject as PermissionSubject,
      })
    )
  )
}
