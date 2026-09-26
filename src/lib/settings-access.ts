import { getCachedMembership } from '@/lib/cached-session'
import { PermissionAction, PermissionSubject, resolveAuthorization } from '@/lib/permissions'

/**
 * Whether this user may change workshop settings.
 *
 * The same rule the settings layout enforces, lifted out so pages elsewhere
 * can decide whether to offer a shortcut into settings at all. Pointing a
 * technician at a page that will redirect them is worse than not offering the
 * link: it reads as the app being broken rather than as a permission they do
 * not have.
 *
 * Owners, admins and super admins always qualify. Everyone else is decided by
 * `resolveAuthorization`, the same rule the settings actions enforce: a role
 * marked admin qualifies, a custom role needs UPDATE on settings, and a member
 * with no role does not (UNASSIGNED_MEMBER_ACCESS).
 */
export async function canEditSettings(
  userId: string,
  role: string | null | undefined
): Promise<boolean> {
  if (role === 'owner' || role === 'admin' || role === 'super_admin') return true
  if (!userId) return false

  const membership = await getCachedMembership(userId)
  return resolveAuthorization(membership, [
    { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
  ]).allowed
}
