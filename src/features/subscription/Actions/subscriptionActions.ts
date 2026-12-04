'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { getStripeClient } from '@/lib/stripe-config'
import { demoGuard } from '@/lib/demo'
import { isDemoContext } from '@/lib/api-demo-guard'

/**
 * Cancel at period end, or take that back. Billing is an owner's or admin's
 * decision: cancel checked that and resume did not, so any member could
 * restart a subscription the owner had cancelled.
 *
 * Stripe is called between two short transactions rather than inside one: a
 * transaction held open across someone else's server times out on a slow
 * answer and leaves Stripe changed with the row unchanged.
 */
async function setCancelAtPeriodEnd(organizationId: string, cancel: boolean) {
  demoGuard()
  if (await isDemoContext(organizationId)) {
    return { cancelAtPeriodEnd: cancel }
  }

  const subscription = await withTenant(organizationId, (tx) =>
    tx.subscription.findUnique({
      where: { organizationId },
      select: { stripeSubscriptionId: true },
    })
  )
  if (!subscription?.stripeSubscriptionId) {
    throw new Error('No active subscription found')
  }

  const stripe = await getStripeClient()
  await stripe.subscriptions.update(subscription.stripeSubscriptionId, {
    cancel_at_period_end: cancel,
  })

  await withTenant(organizationId, (tx) =>
    tx.subscription.update({
      where: { organizationId },
      data: { cancelAtPeriodEnd: cancel },
    })
  )

  return { cancelAtPeriodEnd: cancel }
}

export async function cancelSubscription() {
  return withAuth(
    async ({ organizationId, isAdmin }) => {
      if (!isAdmin) {
        throw new Error('Only owners and admins can change the subscription')
      }
      return setCancelAtPeriodEnd(organizationId, true)
    },
    {
      skipSubscriptionCheck: true,
      audit: () => ({
        action: 'subscription.cancel',
        entity: 'Subscription',
        details: { key: 'subscription_cancel' },
      }),
    }
  )
}

export async function resumeSubscription() {
  return withAuth(
    async ({ organizationId, isAdmin }) => {
      if (!isAdmin) {
        throw new Error('Only owners and admins can change the subscription')
      }
      return setCancelAtPeriodEnd(organizationId, false)
    },
    {
      skipSubscriptionCheck: true,
      audit: () => ({
        action: 'subscription.resume',
        entity: 'Subscription',
        details: { key: 'subscription_resume' },
      }),
    }
  )
}
