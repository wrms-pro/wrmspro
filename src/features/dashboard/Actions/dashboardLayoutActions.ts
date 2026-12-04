'use server'

import { db } from '@/lib/db'
import { Prisma } from '@prisma/client'
import { getCachedSession } from '@/lib/cached-session'
import { withTenant } from '@/lib/tenant-db'
import { normalizeError } from '@/lib/errors'
import { normalizeLayout } from '../dashboard-grid-config'
import { customCardId } from '../custom-cards/registry'

/**
 * Persists the current user's dashboard layout. Input is normalized against
 * the known card set and grid bounds, so arbitrary payloads can never store
 * anything but a valid layout. Session-scoped: the layout is a property of
 * the user, not the organization.
 */
export async function saveDashboardLayout(input: unknown) {
  try {
    const session = await getCachedSession()
    if (!session?.user?.id) {
      return {
        ok: false,
        success: false,
        code: 'AUTHORIZATION_ERROR' as const,
        error: 'Unauthorized',
      }
    }

    // ADR-014 class 4, resolved: one `withTenant` per membership.
    //
    // The layout is stored on the user row and is one layout across every
    // workshop they belong to, so the set of cards it has to be validated
    // against is the user's rows in all of them -- and `app.current_organization`
    // holds one. `dashboard_widgets` carries an organizationId and does have a
    // policy, so read on the module client this returns nothing under RLS,
    // `normalizeLayout` finds no custom cards to keep, and saving the layout
    // silently deletes every one of them.
    //
    // `organization_members` carries no policy (it is what establishes the
    // current organisation), so listing the memberships needs no tenant.
    const memberships = await db.organizationMember.findMany({
      where: { userId: session.user.id },
      select: { organizationId: true },
    })

    // Sequential: each iteration takes a connection, and a user in several
    // workshops would otherwise open all of them at once.
    const widgetIds: string[] = []
    for (const { organizationId } of memberships) {
      const widgets = await withTenant(organizationId, (tx) =>
        tx.dashboardWidget.findMany({
          where: { userId: session.user.id, organizationId },
          select: { id: true },
        })
      )
      widgetIds.push(...widgets.map((w) => customCardId(w.id)))
    }

    const layout = normalizeLayout(input, widgetIds)
    await db.user.update({
      where: { id: session.user.id },
      data: { dashboardLayout: layout as unknown as Prisma.InputJsonValue },
    })
    return { ok: true, success: true }
  } catch (error) {
    const normalized = normalizeError(error, { operation: 'write' })
    return {
      ok: false,
      success: false,
      code: normalized.code,
      refId: normalized.reference,
      error: normalized.message,
      reference: normalized.reference,
    }
  }
}

/** Resets the current user's dashboard to the default layout. */
export async function resetDashboardLayout() {
  try {
    const session = await getCachedSession()
    if (!session?.user?.id) {
      return {
        ok: false,
        success: false,
        code: 'AUTHORIZATION_ERROR' as const,
        error: 'Unauthorized',
      }
    }

    await db.user.update({
      where: { id: session.user.id },
      data: { dashboardLayout: Prisma.DbNull },
    })
    return { ok: true, success: true }
  } catch (error) {
    const normalized = normalizeError(error, { operation: 'write' })
    return {
      ok: false,
      success: false,
      code: normalized.code,
      refId: normalized.reference,
      error: normalized.message,
      reference: normalized.reference,
    }
  }
}
