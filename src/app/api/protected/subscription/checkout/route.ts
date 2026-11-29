import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { headers } from 'next/headers'
import { getCachedMembership } from '@/lib/cached-session'
import { canManageBilling } from '@/lib/permissions'
import { getStripeClient, getStripeConfig } from '@/lib/stripe-config'
import { isDemoMode } from '@/lib/demo'
import { assertDemoReadOnlyAllowed } from '@/lib/api-demo-guard'
import { apiError } from '@/lib/api-error'
import { showableStripeError } from '@/lib/stripe-errors'
import { TRIAL_DAYS } from '@/lib/features'
import { withTenant } from '@/lib/tenant-db'
import {
  annualBillingAvailable,
  type BillingInterval,
  extraUserPriceIdFor,
  isBillingInterval,
  LIVE_STRIPE_STATUSES,
  planForPriceId,
  priceIdForPlan,
} from '@/lib/subscription-plans'

const VALID_PLANS = ['starter', 'small', 'team', 'large'] as const
type ValidPlan = (typeof VALID_PLANS)[number]

export async function POST(request: Request) {
  try {
    if (isDemoMode) {
      return NextResponse.json({ error: 'This action is disabled on the demo.' }, { status: 403 })
    }

    const session = await auth.api.getSession({ headers: new Headers(await headers()) })
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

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

    const body = await request.json()
    const plan = body.plan as string
    const extraUsers = Math.min(1000, Math.max(0, parseInt(body.extraUsers ?? '0', 10) || 0))
    const interval: BillingInterval = body.interval === undefined ? 'month' : body.interval

    if (!isBillingInterval(interval)) {
      return NextResponse.json({ error: 'Invalid billing interval' }, { status: 400 })
    }

    if (!VALID_PLANS.includes(plan as ValidPlan)) {
      return NextResponse.json(
        { error: `Invalid plan. Must be one of: ${VALID_PLANS.join(', ')}` },
        { status: 400 }
      )
    }

    const config = await getStripeConfig()
    const priceId = priceIdForPlan(plan as ValidPlan, config, interval)

    if (interval === 'year' && !annualBillingAvailable(config)) {
      return NextResponse.json(
        { error: 'Annual billing is not available yet. Please choose monthly.' },
        { status: 400 }
      )
    }

    if (!priceId) {
      return NextResponse.json(
        { error: `Stripe price ID not configured for ${plan} plan` },
        { status: 500 }
      )
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
    const stripe = await getStripeClient()

    const existing = await withTenant(membership.organizationId, (tx) =>
      tx.subscription.findUnique({
        where: { organizationId: membership.organizationId },
        select: {
          stripeSubscriptionId: true,
          stripeCustomerId: true,
          status: true,
          currentPeriodEnd: true,
        },
      })
    )

    // A workshop that already pays changes plan on its subscription; it never
    // gets a second one. Checkout here used to create a new subscription every
    // time, so a paying workshop picking another plan was billed for both:
    // the app recorded only the new one and Stripe kept charging the old.
    //
    // The change is confirmed on Stripe's own page, which shows the prorated
    // amount before anything is charged. That page needs "customers can switch
    // plans" enabled in the Stripe billing portal settings; when it is not,
    // the workshop is told how to change plan instead of being billed twice.
    if (existing?.stripeSubscriptionId && LIVE_STRIPE_STATUSES.includes(existing.status)) {
      const current = await stripe.subscriptions.retrieve(existing.stripeSubscriptionId)
      if (current.status !== 'canceled' && current.status !== 'incomplete_expired') {
        const baseItem =
          current.items.data.find((item) => planForPriceId(item.price?.id, config)) ??
          current.items.data[0]
        const customer =
          typeof current.customer === 'string' ? current.customer : current.customer.id

        // Extra seats move with the plan: Stripe will not put a monthly and a
        // yearly price on one subscription.
        const seatPriceIds = [config.extraUserPriceId, config.extraUserAnnualPriceId].filter(
          Boolean
        )
        const seatItem = current.items.data.find(
          (item) =>
            item.id !== baseItem.id && item.price?.id && seatPriceIds.includes(item.price.id)
        )
        const targetSeatPrice = extraUserPriceIdFor(config, interval)
        const items: { id: string; price: string; quantity: number }[] = [
          { id: baseItem.id, price: priceId, quantity: 1 },
        ]
        if (seatItem && seatItem.price?.id !== targetSeatPrice) {
          if (!targetSeatPrice) {
            return NextResponse.json(
              {
                error:
                  'Your extra users cannot move to this billing period yet. ' +
                  'Keep your current billing period, or contact support.',
              },
              { status: 409 }
            )
          }
          items.push({ id: seatItem.id, price: targetSeatPrice, quantity: seatItem.quantity ?? 1 })
        }

        try {
          const portal = await stripe.billingPortal.sessions.create({
            customer,
            return_url: `${appUrl}/settings/subscription`,
            flow_data: {
              type: 'subscription_update_confirm',
              subscription_update_confirm: {
                subscription: current.id,
                items,
              },
              after_completion: {
                type: 'redirect',
                redirect: { return_url: `${appUrl}/settings/subscription?subscription=success` },
              },
            },
          })
          return NextResponse.json({ url: portal.url })
        } catch {
          // Stripe refuses this flow when plan switching is off in the portal
          // settings. Refusing here is the safe answer: never a second charge.
          return NextResponse.json(
            {
              error:
                'You already have a subscription, so it cannot be bought again. ' +
                'Use "Manage Payment Methods & Invoices" to change your plan, or contact support.',
            },
            { status: 409 }
          )
        }
      }
    }

    // Build the line items: base plan + optional extra user seats
    const lineItems: { price: string; quantity: number }[] = [{ price: priceId, quantity: 1 }]

    // Without a seat price the seats could not be charged -- but the webhook
    // would still grant them from the checkout's metadata. Refuse instead.
    const seatPriceId = extraUserPriceIdFor(config, interval)
    if (extraUsers > 0 && !seatPriceId) {
      return NextResponse.json(
        { error: 'Extra users cannot be bought yet. Please contact support.' },
        { status: 500 }
      )
    }

    if (extraUsers > 0) {
      lineItems.push({ price: seatPriceId, quantity: extraUsers })
    }

    // The free trial is for a workshop's first subscription. One that has
    // subscribed before (and cancelled) starts paying straight away, and is
    // billed to the Stripe customer it already has rather than a new one.
    const hadSubscription = Boolean(existing?.stripeSubscriptionId)

    // A workshop that signed up without a card is already on the free trial
    // (a local `trialing` row with no Stripe subscription). Checkout used to
    // start a fresh 14-day Stripe trial on top, so one that subscribed on the
    // last day got 28 days free and one whose trial had lapsed got 14 more.
    // It keeps only the days it has left; once they are gone it pays today.
    // Stripe needs a trial end at least 48 hours out, so a trial closer to its
    // end than that is simply finished early -- a day or so, never a double.
    const MIN_TRIAL_MS = 49 * 60 * 60 * 1000
    let trial: { trial_period_days: number } | { trial_end: number } | null = null
    if (!hadSubscription) {
      if (!existing) {
        trial = { trial_period_days: TRIAL_DAYS }
      } else if (
        existing.status === 'trialing' &&
        existing.currentPeriodEnd &&
        existing.currentPeriodEnd.getTime() - Date.now() > MIN_TRIAL_MS
      ) {
        trial = { trial_end: Math.floor(existing.currentPeriodEnd.getTime() / 1000) }
      }
    }

    const checkoutSession = await stripe.checkout.sessions.create({
      mode: 'subscription',
      ...(existing?.stripeCustomerId
        ? { customer: existing.stripeCustomerId }
        : { customer_email: session.user.email }),
      line_items: lineItems,
      allow_promotion_codes: true,
      subscription_data: {
        ...(trial ?? {}),
        metadata: {
          plan,
          interval,
          extraUsers: String(extraUsers),
          organizationId: membership.organizationId,
        },
      },
      metadata: {
        type: 'subscription',
        plan,
        interval,
        extraUsers: String(extraUsers),
        organizationId: membership.organizationId,
      },
      success_url: `${appUrl}/settings/subscription?subscription=success`,
      cancel_url: `${appUrl}/settings/subscription`,
    })

    return NextResponse.json({ url: checkoutSession.url })
  } catch (error) {
    return apiError(showableStripeError(error), {
      fallback: 'Checkout failed',
      context: { route: 'subscription/checkout' },
    })
  }
}
