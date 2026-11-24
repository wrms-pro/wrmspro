import { CronJob } from 'cron'
import Stripe from 'stripe'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { forEachOrganization } from './for-each-organization'
import { getStripeClient, getStripeConfig } from '@/lib/stripe-config'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'

/** Every line this job writes carries `job`, so one job can be isolated in a log search. */
const log = logger.child({ job: 'check-subscriptions' })

export function mapStripeStatus(stripeStatus: string): string {
  switch (stripeStatus) {
    case 'active':
      return 'active'
    case 'trialing':
      return 'trialing'
    case 'past_due':
      return 'past_due'
    default:
      return 'canceled'
  }
}

export function resolveLicensePlan(internalStatus: string, planName: string): string {
  if (internalStatus !== 'active' && internalStatus !== 'trialing') {
    return 'free'
  }
  // The same names planForSubscription grants. This used to look for the
  // retired "enterprise" and "pro" plans, so every renewal the sweep noticed
  // rewrote a paying Starter/Small/Team/Large workshop's license.plan to "free".
  const lower = planName.toLowerCase()
  if (lower.includes('large')) return 'large'
  if (lower.includes('team')) return 'team'
  if (lower.includes('small')) return 'small'
  if (lower.includes('starter')) return 'starter'
  return 'free'
}

async function syncSubscription(
  stripe: Stripe,
  sub: {
    id: string
    organizationId: string
    stripeSubscriptionId: string | null
    status: string
    currentPeriodStart: Date | null
    currentPeriodEnd: Date | null
    cancelAtPeriodEnd: boolean
    plan: { name: string }
  }
) {
  const stripeSub = await stripe.subscriptions.retrieve(sub.stripeSubscriptionId!)

  const newStatus = mapStripeStatus(stripeSub.status)
  const currentItem = stripeSub.items.data[0]
  const periodStart = currentItem?.current_period_start
    ? new Date(currentItem.current_period_start * 1000)
    : null
  const periodEnd = currentItem?.current_period_end
    ? new Date(currentItem.current_period_end * 1000)
    : null
  const cancelAtPeriodEnd = stripeSub.cancel_at_period_end

  const statusChanged = sub.status !== newStatus
  const periodEndChanged = periodEnd?.getTime() !== sub.currentPeriodEnd?.getTime()
  const periodStartChanged = periodStart?.getTime() !== sub.currentPeriodStart?.getTime()
  const cancelChanged = sub.cancelAtPeriodEnd !== cancelAtPeriodEnd

  if (!statusChanged && !periodEndChanged && !periodStartChanged && !cancelChanged) {
    return false
  }

  const licensePlan = resolveLicensePlan(newStatus, sub.plan.name)

  const orgMember = await db.organizationMember.findFirst({
    where: { organizationId: sub.organizationId },
    select: { userId: true },
  })

  // Sequential inside one transaction rather than a batch array: `withTenant`
  // opens the transaction and Prisma does not nest, and the array form never
  // bought concurrency -- one connection runs one statement at a time.
  //
  // Both writes together on purpose. A subscription row saying "active" beside
  // a `license.plan` still saying "free" is a customer who has paid and is
  // locked out of what they paid for.
  await withTenant(sub.organizationId, async (tx) => {
    await tx.subscription.update({
      where: { id: sub.id },
      data: {
        status: newStatus,
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd,
      },
    })
    if (orgMember) {
      await tx.appSetting.upsert({
        where: { organizationId_key: { organizationId: sub.organizationId, key: 'license.plan' } },
        create: {
          organizationId: sub.organizationId,
          key: 'license.plan',
          value: licensePlan,
          userId: orgMember.userId,
        },
        update: { value: licensePlan },
      })
    }
  })

  return true
}

async function cancelOrphanedSubscription(subId: string, organizationId: string) {
  const orgMember = await db.organizationMember.findFirst({
    where: { organizationId },
    select: { userId: true },
  })

  await withTenant(organizationId, async (tx) => {
    await tx.subscription.update({ where: { id: subId }, data: { status: 'canceled' } })
    if (orgMember) {
      await tx.appSetting.upsert({
        where: { organizationId_key: { organizationId, key: 'license.plan' } },
        create: { organizationId, key: 'license.plan', value: 'free', userId: orgMember.userId },
        update: { value: 'free' },
      })
    }
  })
}

/**
 * Expire a local 14-day free trial whose period has lapsed.
 * Transitions status to 'incomplete_expired' and sets license.plan to 'free'.
 */
export async function expireLocalTrial(subId: string, organizationId: string) {
  const orgMember = await db.organizationMember.findFirst({
    where: { organizationId },
    select: { userId: true },
  })

  await withTenant(organizationId, async (tx) => {
    await tx.subscription.update({
      where: { id: subId },
      data: { status: 'incomplete_expired' },
    })
    if (orgMember) {
      await tx.appSetting.upsert({
        where: { organizationId_key: { organizationId, key: 'license.plan' } },
        create: { organizationId, key: 'license.plan', value: 'free', userId: orgMember.userId },
        update: { value: 'free' },
      })
    }
  })
  log.info('Expired lapsed local 14-day free trial', { organizationId, subscriptionId: subId })
}

/** One tick of the job, callable by the timer below or over HTTP (see cron/jobs.ts). */
export async function runCheckSubscriptions(): Promise<void> {
  await withJobLease('check-subscriptions', async () => {
    try {
      const config = await getStripeConfig()
      let stripe: Stripe | null = null
      if (config.secretKey) {
        try {
          stripe = await getStripeClient()
        } catch (stripeErr) {
          log.warn('Stripe client initialization failed; continuing with local trial sweep', {
            err: stripeErr,
          })
        }
      }

      // One workshop at a time. ADR-014 class 3, resolved by iterating
      // rather than by an exempt connection -- see `for-each-organization.ts`.
      //
      // Checks both Stripe subscriptions and local 14-day trials so lapsed trials
      // are accurately expired even if no payment method was provided.
      const sweep = await forEachOrganization('check-subscriptions', (organizationId) =>
        withTenant(organizationId, (tx) =>
          tx.subscription.findMany({
            where: {
              organizationId,
              status: { in: ['active', 'past_due', 'trialing'] },
            },
            include: { plan: true },
          })
        )
      )
      const subscriptions = sweep.results.flat()

      let synced = 0
      let errors = 0
      const now = new Date()

      for (const sub of subscriptions) {
        // Local 14-day trial without Stripe subscription
        if (!sub.stripeSubscriptionId) {
          if (sub.status === 'trialing' && sub.currentPeriodEnd && now > sub.currentPeriodEnd) {
            try {
              await expireLocalTrial(sub.id, sub.organizationId)
              synced++
            } catch (err) {
              errors++
              log.error('Could not expire lapsed local trial', { subscriptionId: sub.id, err })
            }
          }
          continue
        }

        // Subscription backed by Stripe
        if (!stripe) continue

        try {
          const changed = await syncSubscription(stripe, sub)
          if (changed) synced++
        } catch (error) {
          if (error instanceof Stripe.errors.StripeError && error.code === 'resource_missing') {
            try {
              await cancelOrphanedSubscription(sub.id, sub.organizationId)
              synced++
            } catch (dbError) {
              errors++
              log.error('Could not cancel orphaned subscription', {
                subscriptionId: sub.id,
                err: dbError,
              })
            }
          } else {
            errors++
            log.error('Subscription validation failed', { subscriptionId: sub.id, err: error })
          }
        }
      }

      if (synced > 0 || errors > 0) {
        log.info('Subscription validation complete', { synced, errors })
      }
    } catch (error) {
      log.error('Subscription validation sweep failed', { err: error })
    }
  })
}

/** Cloud mode: validates subscriptions against Stripe daily at 01:00 UTC */
export function checkSubscriptions() {
  const isCloud = process.env.WRMS_MODE === 'cloud'
  if (!isCloud) return

  const job = new CronJob('0 1 * * *', runCheckSubscriptions)

  job.start()
}
