import { NextResponse } from 'next/server'
import { getCachedSession, getCachedMembership } from '@/lib/cached-session'
import {
  isBloggerRole,
  hasPermission,
  PermissionAction,
  PermissionSubject,
} from '@/lib/permissions'
import { withTenant } from '@/lib/tenant-db'
import { apiError, apiJsonError } from '@/lib/api-error'
import { assertDemoReadOnlyAllowed } from '@/lib/api-demo-guard'

export const dynamic = 'force-dynamic'

/**
 * Work orders API endpoint.
 * Protected by multi-tenant organization scoping and strict staff role boundaries.
 * Staff assigned dedicated "Blogger" role are strictly isolated and returned HTTP 403.
 */
export async function GET() {
  const session = await getCachedSession()

  if (!session?.user?.id) {
    return apiJsonError({
      error: 'Unauthorized',
      code: 'AUTHENTICATION_ERROR',
      errorClass: 'AUTH_EXPIRED',
      status: 401,
      route: '/api/work-orders',
    })
  }

  const membership = await getCachedMembership(session.user.id)
  if (!membership?.organizationId) {
    return apiJsonError({
      error: 'Unauthorized: No organization found',
      code: 'AUTHENTICATION_ERROR',
      errorClass: 'AUTH_EXPIRED',
      status: 401,
      route: '/api/work-orders',
      userId: session.user.id,
    })
  }

  const isOwnerOrAdmin =
    membership.role === 'owner' ||
    membership.role === 'admin' ||
    membership.customRole?.isAdmin === true
  const isSuperAdmin = (session.user as { isSuperAdmin?: boolean }).isSuperAdmin === true

  if (!isOwnerOrAdmin && !isSuperAdmin) {
    // Critical security check: Blogger role is strictly isolated from core workshop data
    // Bloggers are redirected to /blog-admin by the authenticated layout.
    if (isBloggerRole(membership)) {
      return apiJsonError({
        error: 'Forbidden: Blogger role is strictly isolated from work orders',
        code: 'AUTHORIZATION_ERROR',
        errorClass: 'READ_FAILED',
        status: 403,
        route: '/api/work-orders',
        organizationId: membership.organizationId,
        userId: session.user.id,
      })
    }

    const permissions = membership.customRole?.permissions ?? []
    const canRead = hasPermission(permissions, {
      action: PermissionAction.READ,
      subject: PermissionSubject.WORK_ORDERS,
    })

    if (!canRead) {
      return apiJsonError({
        error: 'Forbidden: Insufficient permissions for work orders',
        code: 'AUTHORIZATION_ERROR',
        errorClass: 'READ_FAILED',
        status: 403,
        route: '/api/work-orders',
        organizationId: membership.organizationId,
        userId: session.user.id,
      })
    }
  }

  try {
    const workOrders = await withTenant(membership.organizationId, (tx) =>
      tx.serviceRecord.findMany({
        where: { organizationId: membership.organizationId },
        orderBy: [{ serviceDate: 'desc' }, { createdAt: 'desc' }],
        take: 50,
        select: {
          id: true,
          title: true,
          status: true,
          invoiceNumber: true,
          serviceDate: true,
          totalAmount: true,
          vehicle: { select: { id: true, make: true, model: true, licensePlate: true } },
          customer: { select: { id: true, name: true, email: true } },
        },
      })
    )

    return NextResponse.json({ success: true, data: workOrders })
  } catch (err: unknown) {
    return apiError(err, {
      fallback: 'Failed to load work orders',
      operation: 'read',
      context: {
        organizationId: membership.organizationId,
        userId: session.user.id,
        route: '/api/work-orders',
      },
    })
  }
}

export async function POST() {
  const session = await getCachedSession()

  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const membership = await getCachedMembership(session.user.id)
  if (!membership?.organizationId) {
    return NextResponse.json({ error: 'Unauthorized: No organization found' }, { status: 401 })
  }

  const demoBlocked = await assertDemoReadOnlyAllowed(membership.organizationId)
  if (demoBlocked) return demoBlocked

  if (isBloggerRole(membership)) {
    return NextResponse.json(
      { error: 'Forbidden: Blogger role is strictly isolated from work orders' },
      { status: 403 }
    )
  }

  return NextResponse.json({ error: 'Not implemented' }, { status: 501 })
}
