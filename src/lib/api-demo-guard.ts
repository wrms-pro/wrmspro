import { type NextRequest, NextResponse } from 'next/server'
import { getCachedSession, getCachedMembership } from '@/lib/cached-session'
import { logger } from '@/lib/logger'

export const DEMO_ORG_ID = 'cmmh0vczm0000oiyan37vuyqf'

export function isDemoOrganization(orgId: string | null | undefined): boolean {
  return orgId === DEMO_ORG_ID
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
