'use server'

import { db } from '@/lib/db'
import { Prisma } from '@/generated/prisma/client'
import { getCachedSession } from '@/lib/cached-session'
import { normalizeLayout } from '../dashboard-grid-config'
import { customCardId } from '../custom-cards/registry'

/**
 * Persists the current user's dashboard layout. Input is normalized against
 * the known card set and grid bounds, so arbitrary payloads can never store
 * anything but a valid layout. Session-scoped: the layout is a property of
 * the user, not the organization.
 */
export async function saveDashboardLayout(input: unknown) {
  const session = await getCachedSession()
  if (!session?.user?.id) return { success: false }

  // Deliberately not in a tenant transaction, and it cannot be. The layout is
  // stored on the user row and is one layout across every workshop they belong
  // to, so the set of cards it has to be validated against is the user's rows
  // in all of them -- and `app.current_organization` holds one.
  //
  // `dashboard_widgets` does carry an organizationId and does have a policy,
  // so under row-level security this returns nothing, `normalizeLayout` finds
  // no custom cards to keep, and saving the layout quietly drops every one of
  // them. Same shape and same failure as `getMaxOrganizations`; ADR-014
  // class 4 records both and the decision covers them together.
  const widgets = await db.dashboardWidget.findMany({
    where: { userId: session.user.id },
    select: { id: true },
  })
  const layout = normalizeLayout(
    input,
    widgets.map((w) => customCardId(w.id))
  )
  await db.user.update({
    where: { id: session.user.id },
    data: { dashboardLayout: layout as unknown as Prisma.InputJsonValue },
  })
  return { success: true }
}

/** Resets the current user's dashboard to the default layout. */
export async function resetDashboardLayout() {
  const session = await getCachedSession()
  if (!session?.user?.id) return { success: false }

  await db.user.update({
    where: { id: session.user.id },
    data: { dashboardLayout: Prisma.DbNull },
  })
  return { success: true }
}
