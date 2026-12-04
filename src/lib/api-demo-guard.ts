import { type NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { getCachedSession, getCachedMembership } from '@/lib/cached-session'
import { isDemoMode } from '@/lib/demo'
import { logger } from '@/lib/logger'

export const DEMO_ORG_ID = 'cmmh0vczm0000oiyan37vuyqf'
const DEMO_USER_ID = 'IqcAL6GKoedJNO8Xi6UJkCM5YZqgS9uU'
const DEMO_USER_EMAIL = process.env.DEMO_USER_EMAIL || 'demo@wrms-pro.com'

export function isDemoOrganization(orgId: string | null | undefined): boolean {
  return orgId === DEMO_ORG_ID
}

/**
 * Returns true if the current operation targets the known demo organization,
 * runs in DEMO_MODE, or executes inside an active demo user session/cookie.
 * Safely falls back when called outside a Next.js request context (e.g. cron).
 */
export async function isDemoContext(organizationId?: string | null): Promise<boolean> {
  if (isDemoMode || isDemoOrganization(organizationId)) {
    return true
  }

  try {
    const h = await headers()
    const cookieHeader = h.get('cookie') || ''
    if (cookieHeader.includes('wrms_demo_active=true')) {
      return true
    }
  } catch {
    // No Next.js request headers context (e.g., cron job or unit test)
  }

  try {
    const session = await getCachedSession()
    if (session?.user?.email === DEMO_USER_EMAIL || session?.user?.id === DEMO_USER_ID) {
      return true
    }
    if (session?.user?.id) {
      const membership = await getCachedMembership(session.user.id)
      if (isDemoOrganization(membership?.organizationId)) {
        return true
      }
    }
  } catch {
    // No session context
  }

  return false
}

/**
 * Layer 2 API Route Guard:
 * Blocks mutation endpoints (uploads, imports, work order creation) when accessed
 * under the live demo tenant session.
 *
 * Returns an HTTP 403 Forbidden response if the active tenant is DEMO_ORG_ID,
 * or null if the request belongs to a real customer or unauthenticated visitor.
 */
export async function assertDemoReadOnlyAllowed(
  requestOrOrgId?: NextRequest | Request | string | null
): Promise<NextResponse | null> {
  try {
    let orgId: string | null = null

    if (typeof requestOrOrgId === 'string') {
      orgId = requestOrOrgId
    } else {
      const session = await getCachedSession()
      if (!session?.user?.id) return null // Let standard auth middleware handle unauthenticated requests

      const membership = await getCachedMembership(session.user.id)
      orgId = membership?.organizationId || null
    }

    if (orgId === DEMO_ORG_ID) {
      return NextResponse.json(
        {
          error: 'DEMO_READ_ONLY',
          message: 'This is a live demo. Sign up for a free trial to save changes.',
        },
        { status: 403 }
      )
    }

    return null
  } catch (error) {
    // Fail closed: if we can't verify identity, block the mutation
    logger.error('Demo guard verification failed', { error })
    return NextResponse.json({ error: 'Verification failed' }, { status: 403 })
  }
}
