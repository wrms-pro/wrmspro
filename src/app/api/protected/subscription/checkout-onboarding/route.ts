import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { headers } from 'next/headers'
import { getStripeClient, getStripeConfig } from '@/lib/stripe-config'
import { isDemoMode } from '@/lib/demo'
import { assertDemoReadOnlyAllowed } from '@/lib/api-demo-guard'
import { apiError } from '@/lib/api-error'
import { showableStripeError } from '@/lib/stripe-errors'
import { TRIAL_DAYS } from '@/lib/features'
import { db } from '@/lib/db'

const VALID_PLANS = ['starter', 'small', 'team', 'large'] as const
type ValidPlan = (typeof VALID_PLANS)[number]

function getPriceId(plan: ValidPlan, config: Awaited<ReturnType<typeof getStripeConfig>>): string {
  switch (plan) {
    case 'starter':
      return config.starterPriceId
    case 'small':
      return config.smallPriceId
    case 'team':
      return config.teamPriceId
    case 'large':
      return config.largePriceId
  }
}

export async function POST(request: Request) {
  try {
    if (isDemoMode) {
      return NextResponse.json({ error: 'This action is disabled on the demo.' }, { status: 403 })
    }

    const session = await auth.api.getSession({ headers: new Headers(await headers()) })
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const demoBlocked = await assertDemoReadOnlyAllowed()
    if (demoBlocked) return demoBlocked

    const body = await request.json()
    const plan = body.plan as string
    const workshopName = body.workshopName as string
    // Enforce clean state onboarding: never flag sample data for new workshops
    const enforceCleanState = true
    const loadSampleData = enforceCleanState ? false : Boolean(body.loadSampleData)
    const timezone = body.timezone as string | undefined

    if (!VALID_PLANS.includes(plan as ValidPlan)) {
      return NextResponse.json(
        { error: `Invalid plan. Must be one of: ${VALID_PLANS.join(', ')}` },
        { status: 400 }
      )
    }

    if (!workshopName || typeof workshopName !== 'string' || workshopName.trim().length === 0) {
      return NextResponse.json({ error: 'Workshop name is required' }, { status: 400 })
    }

    // Onboarding creates a workshop, and finalizing refuses a user who already
    // has one -- after Stripe has taken the card. Refusing here, before
    // checkout, is what stops a subscription being charged for a workshop that
    // is never created. organization_members carries no policy, as elsewhere.
    const existingMembership = await db.organizationMember.findFirst({
      where: { userId: session.user.id },
      select: { organizationId: true },
    })
    if (existingMembership) {
      return NextResponse.json(
        {
          error:
            'You already belong to a workshop. Manage its plan under Settings -> Subscription.',
        },
        { status: 409 }
      )
    }

    const config = await getStripeConfig()
    const priceId = getPriceId(plan as ValidPlan, config)

    if (!priceId) {
      return NextResponse.json(
        { error: `Stripe price ID not configured for ${plan} plan` },
        { status: 500 }
      )
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
    const stripe = await getStripeClient()

    const lineItems: { price: string; quantity: number }[] = [{ price: priceId, quantity: 1 }]

    const metadata = {
      type: 'onboarding_subscription',
      plan,
      userId: session.user.id,
      workshopName,
      loadSampleData: String(loadSampleData),
      timezone: timezone || '',
    }

    const checkoutSession = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer_email: session.user.email,
      line_items: lineItems,
      allow_promotion_codes: true,
      subscription_data: {
        trial_period_days: TRIAL_DAYS,
        metadata: metadata,
      },
      metadata: metadata,
      success_url: `${appUrl}/onboarding/finalize?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/onboarding`,
    })

    return NextResponse.json({ url: checkoutSession.url })
  } catch (error) {
    return apiError(showableStripeError(error), {
      fallback: 'Checkout failed',
      context: { route: 'subscription/checkout-onboarding' },
    })
  }
}
