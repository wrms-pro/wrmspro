import 'server-only'

import { getCachedMembership } from '@/lib/cached-session'
import { PermissionAction, PermissionSubject, resolveAuthorization } from '@/lib/permissions'
import type { AuthContext } from '@/lib/with-auth'

export type TimesheetAccess = { canView: boolean; canEdit: boolean }

/**
 * What the signed-in member may do with timesheets, decided by the same
 * `resolveAuthorization` that `withAuth` uses -- so a button the UI shows is
 * one the action behind it will accept, and one it hides is one it would
 * refuse.
 *
 * For deciding what to render only. Every timesheet action still states its
 * own `requiredPermissions`; this is never the check that protects data.
 */
export async function timesheetAccess(ctx: AuthContext): Promise<TimesheetAccess> {
  const membership = await getCachedMembership(ctx.userId)
  const options = { isSuperAdmin: ctx.isSuperAdmin }
  return {
    canView: resolveAuthorization(
      membership,
      [{ action: PermissionAction.READ, subject: PermissionSubject.TIMESHEETS }],
      options
    ).allowed,
    canEdit: resolveAuthorization(
      membership,
      [{ action: PermissionAction.UPDATE, subject: PermissionSubject.TIMESHEETS }],
      options
    ).allowed,
  }
}
