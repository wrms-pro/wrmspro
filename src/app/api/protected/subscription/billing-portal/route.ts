import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { headers } from 'next/headers'
import { getCachedMembership } from '@/lib/cached-session'
import { canManageBilling } from '@/lib/permissions'
import { withTenant } from '@/lib/tenant-db'
import { getStripeClient } from '@/lib/stripe-config'
import { isDemoMode } from '@/lib/demo'
import { assertDemoReadOnlyAllowed } from '@/lib/api-demo-guard'
import { apiError } from '@/lib/api-error'
import { showableStripeError } from '@/lib/stripe-errors'

export async function POST() {
  try {
    if (isDemoMode) {
      return NextResponse.json({ error: 'This action is disabled on the demo.' }, { status: 403 })
    }

    const session = await auth.api.getSession({ headers: new Headers(await headers()) })
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // The organisation the user is acting in: the `active-org-id` cookie
    // first, then a deterministic fallback. This was `findFirst` by userId
    // alone with no orderBy, so a user who belongs to more than one workshop
    // got whichever membership the planner happened to yield -- on these
    // routes, a card charged against the wrong workshop's subscription.
    const membership = await getCachedMembership(session.user.id)

    if (!membership?.organizationId) {
      return NextResponse.json({ error: 'No organization found' }, { status: 400 })
    }

    const demoBlocked = await assertDemoReadOnlyAllowed(membership.organizationId)
    if (demoBlocked) return demoBlocked

    // Billing is an owner's decision, not any member's. See canManageBilling.
    if (!canManageBilling(membership)) {
      return NextResponse.json(
        { error: 'Only an owner or admin can manage billing' },
        { status: 403 }
      )
    }

    const subscription = await withTenant(membership.organizationId, (tx) =>
      tx.subscription.findUnique({
        where: { organizationId: membership.organizationId },
        select: { stripeCustomerId: true },
      })
    )

    if (!subscription?.stripeCustomerId) {
      return NextResponse.json({ error: 'No billing account found' }, { status: 400 })
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
    const stripe = await getStripeClient()

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: subscription.stripeCustomerId,
      return_url: `${appUrl}/settings/subscription`,
    })

    return NextResponse.json({ url: portalSession.url })
  } catch (error) {
    return apiError(showableStripeError(error), {
      fallback: 'Failed to create billing portal session',
      context: { route: 'subscription/billing-portal' },
    })
  }
}
