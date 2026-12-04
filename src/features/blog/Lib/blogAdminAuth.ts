import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { getCachedUserFlags } from '@/lib/cached-user'
import { AuthorizationError } from '@/lib/errors'
import { isBloggerRole, type MembershipForAuthorization } from '@/lib/permissions'

export type BlogAuthCheckInput = {
  isSuperAdmin?: boolean | null
  membership?: (MembershipForAuthorization & { organizationId?: string | null }) | null
}

/**
 * Only platform Super Admins and explicit Admin members (`role === 'admin'`) may
 * view, configure, or trigger global AI Blog Automation settings and API keys.
 *
 * Workshop Owners (`role === 'owner'`), dedicated Bloggers (`isBloggerRole`),
 * regular Workshop Staff (`role === 'member'`), Portal Customers, and anonymous
 * callers are strictly denied.
 */
export function isPlatformBlogAutomationAdmin({
  isSuperAdmin,
  membership,
}: BlogAuthCheckInput): boolean {
  if (isSuperAdmin === true) return true
  if (!membership) return false
  if (isBloggerRole(membership)) return false
  return membership.role === 'admin'
}

/**
 * Who may manage blog articles inside `/admin/blog` (content CRUD):
 * Super Admins, explicit Admins (`role === 'admin'`), and dedicated Bloggers.
 * Workshop Owners / regular Staff / Customers are denied.
 */
export function canAccessAdminBlogContent({
  isSuperAdmin,
  membership,
}: BlogAuthCheckInput): boolean {
  if (isPlatformBlogAutomationAdmin({ isSuperAdmin, membership })) return true
  return isBloggerRole(membership)
}

export type VerifiedBlogAutomationAdmin = {
  userId: string
  organizationId: string
  role: string
  isSuperAdmin: boolean
}

export async function requirePlatformBlogAutomationAdmin(): Promise<
  { ok: true; ctx: VerifiedBlogAutomationAdmin } | { ok: false; status: 401 | 403; error: string }
> {
  const session = await getCachedSession()
  if (!session?.user?.id) {
    return { ok: false, status: 401, error: 'Unauthorized: authentication required' }
  }

  const [user, membership] = await Promise.all([
    getCachedUserFlags(session.user.id),
    getCachedMembership(session.user.id),
  ])

  const isSuperAdmin = user?.isSuperAdmin === true
  if (!isPlatformBlogAutomationAdmin({ isSuperAdmin, membership })) {
    return {
      ok: false,
      status: 403,
      error: 'Forbidden: AI Blog Automation is restricted to Administrators',
    }
  }

  if (!membership?.organizationId) {
    return {
      ok: false,
      status: 403,
      error: 'Forbidden: active admin organization context required',
    }
  }

  return {
    ok: true,
    ctx: {
      userId: session.user.id,
      organizationId: membership.organizationId,
      role: isSuperAdmin ? 'super_admin' : (membership.role ?? 'admin'),
      isSuperAdmin,
    },
  }
}

export function assertPlatformBlogAutomationAdmin(input: BlogAuthCheckInput): void {
  if (!isPlatformBlogAutomationAdmin(input)) {
    throw new AuthorizationError('Forbidden: AI Blog Automation is restricted to Administrators')
  }
}
