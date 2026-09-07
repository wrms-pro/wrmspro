'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { getStripeClient } from '@/lib/stripe-config'
import { demoGuard } from '@/lib/demo'

export async function cancelSubscription() {
  return withAuth(
    async ({ organizationId, isAdmin }) =>
      withTenant(organizationId, async (tx) => {
        // Billing is not an ordinary member's to change. As with deleteContent,
        // this ran with no requiredPermissions, which admits every member.
        if (!isAdmin) {
          throw new Error('Only owners and admins can change the subscription')
        }
        demoGuard()
        const subscription = await tx.subscription.findUnique({
          where: { organizationId },
        })

        if (!subscription?.stripeSubscriptionId) {
          throw new Error('No active subscription found')
        }

        const stripe = await getStripeClient()

        await stripe.subscriptions.update(subscription.stripeSubscriptionId, {
          cancel_at_period_end: true,
        })

        await tx.subscription.update({
          where: { organizationId },
          data: { cancelAtPeriodEnd: true },
        })

        return { cancelAtPeriodEnd: true }
      }),
    {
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
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        demoGuard()
        const subscription = await tx.subscription.findUnique({
          where: { organizationId },
        })

        if (!subscription?.stripeSubscriptionId) {
          throw new Error('No active subscription found')
        }

        const stripe = await getStripeClient()

        await stripe.subscriptions.update(subscription.stripeSubscriptionId, {
          cancel_at_period_end: false,
        })

        await tx.subscription.update({
          where: { organizationId },
          data: { cancelAtPeriodEnd: false },
        })

        return { cancelAtPeriodEnd: false }
      }),
    {
      audit: () => ({
        action: 'subscription.resume',
        entity: 'Subscription',
        details: { key: 'subscription_resume' },
      }),
    }
  )
}
