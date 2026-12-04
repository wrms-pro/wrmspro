import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { headers } from 'next/headers'
import { getCachedMembership } from '@/lib/cached-session'
import { canManageBilling } from '@/lib/permissions'
import { withTenant } from '@/lib/tenant-db'
import { getStripeClient, getStripeConfig } from '@/lib/stripe-config'
import { isDemoContext } from '@/lib/api-demo-guard'
import { apiError } from '@/lib/api-error'
import { showableStripeError } from '@/lib/stripe-errors'
import { planAndIntervalForPriceId, planForPriceId, priceIdForPlan } from '@/lib/subscription-plans'

export async function POST() {
  try {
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

    if (await isDemoContext(membership.organizationId)) {
      return NextResponse.json({
        amountDue: 0,
        currency: 'aud',
        prorationDate: Math.floor(Date.now() / 1000),
      })
    }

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
      })
    )

    if (!subscription?.stripeSubscriptionId || !subscription.stripeCustomerId) {
      return NextResponse.json({ error: 'No active subscription found' }, { status: 400 })
    }

    if (subscription.status !== 'active') {
      return NextResponse.json({ error: 'Subscription is not active' }, { status: 400 })
    }

    const config = await getStripeConfig()
    const stripe = await getStripeClient()

    const stripeSubscription = await stripe.subscriptions.retrieve(
      subscription.stripeSubscriptionId
    )

    // The same item the upgrade route replaces, so the preview matches it.
    const currentItem =
      stripeSubscription.items.data.find((item) => planForPriceId(item.price?.id, config)) ??
      stripeSubscription.items.data[0]
    if (!currentItem) {
      return NextResponse.json({ error: 'No subscription item found' }, { status: 400 })
    }

    // Same billing period as the upgrade route keeps.
    const interval =
      planAndIntervalForPriceId(currentItem.price?.id, config)?.interval ??
      (currentItem.price?.recurring?.interval === 'year' ? 'year' : 'month')
    const newPriceId = priceIdForPlan('large', config, interval)

    if (!newPriceId) {
      return NextResponse.json({ error: 'Large plan price ID not configured' }, { status: 500 })
    }

    const proration_date = Math.floor(Date.now() / 1000)

    const preview = await stripe.invoices.createPreview({
      customer: subscription.stripeCustomerId,
      subscription: subscription.stripeSubscriptionId,
      subscription_details: {
        items: [
          {
            id: currentItem.id,
            price: newPriceId,
          },
        ],
        proration_date,
      },
    })

    // Only sum proration line items, not regular subscription charges
    // which represent the next renewal period.
    const prorationAmount = preview.lines.data
      .filter((line) => {
        const parent = line.parent
        if (!parent) return false
        if (parent.type === 'invoice_item_details') {
          return parent.invoice_item_details?.proration === true
        }
        if (parent.type === 'subscription_item_details') {
          return parent.subscription_item_details?.proration === true
        }
        return false
      })
      .reduce((sum, line) => sum + line.amount, 0)

    return NextResponse.json({
      amountDue: Math.max(0, prorationAmount) / 100,
      currency: preview.currency,
      prorationDate: proration_date,
    })
  } catch (error) {
    return apiError(showableStripeError(error), {
      fallback: 'Preview failed',
      context: { route: 'subscription/upgrade-preview' },
    })
  }
}
