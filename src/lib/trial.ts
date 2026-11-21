import type { Prisma } from '@prisma/client'
import { TRIAL_DAYS } from './features'

/**
 * Every organisation starts on a trial, because there is no free tier.
 *
 * Before this, a new workshop got no subscription row at all, and
 * `planForSubscription(null)` read that as the free plan -- so the product was
 * permanently free for anyone who never opened billing. The trial is created
 * with the organisation, in the same transaction, so an organisation cannot
 * exist without one.
 *
 * The trial deliberately carries no `stripeSubscriptionId`. It is a local
 * grant, not something Stripe knows about: nobody has entered a card, so there
 * is nothing to reconcile and nothing to cancel. When the owner subscribes,
 * the Stripe webhook upserts this same row by `organizationId` and fills in
 * the Stripe identifiers.
 *
 * The plan it points at is Starter, so a trial is a real trial of a real plan
 * rather than a fourth set of limits nobody chose.
 */

/** Matches the Starter row the subscription webhook upserts, so both converge on one plan. */
const TRIAL_PLAN = {
  name: 'Starter',
  price: 85,
  maxMembers: 1,
  interval: 'month',
} as const

type Tx = Prisma.TransactionClient

export function trialEndsAt(from: Date = new Date()): Date {
  return new Date(from.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000)
}

/**
 * Check whether a user has already used or consumed their free trial grant.
 * Prevents repeat free trial abuse through creating multiple organisations.
 */
export async function hasUserConsumedTrial(tx: Tx, userId: string): Promise<boolean> {
  const previousOrgs = await tx.organizationMember.findMany({
    where: { userId, role: 'owner' },
    select: { organizationId: true },
  })
  if (previousOrgs.length === 0) return false

  const existingSub = await tx.subscription.findFirst({
    where: {
      organizationId: { in: previousOrgs.map((o) => o.organizationId) },
    },
    select: { id: true },
  })
  return Boolean(existingSub)
}

/**
 * Give an organisation its trial, unless it already has a subscription.
 *
 * Idempotent: safe to call on an organisation that has since paid, which is
 * what makes it usable as a backfill as well as on the creation path.
 */
export async function startTrial(
  tx: Tx,
  organizationId: string,
  days: number = TRIAL_DAYS,
  userId?: string
): Promise<void> {
  const existing = await tx.subscription.findUnique({
    where: { organizationId },
    select: { id: true },
  })
  if (existing) return

  // Prevent repeated free trials for the same user
  let effectiveDays = days
  if (userId) {
    const alreadyUsed = await hasUserConsumedTrial(tx, userId)
    if (alreadyUsed) {
      effectiveDays = 0
    }
  }

  // findFirst + create rather than upsert: stripePriceId is the only unique
  // column on the plan, and a trial has no price id to key on.
  let plan = await tx.subscriptionPlan.findFirst({
    where: { name: TRIAL_PLAN.name },
    select: { id: true },
  })
  if (!plan) {
    plan = await tx.subscriptionPlan.create({
      data: {
        name: TRIAL_PLAN.name,
        price: TRIAL_PLAN.price,
        maxMembers: TRIAL_PLAN.maxMembers,
        interval: TRIAL_PLAN.interval,
      },
      select: { id: true },
    })
  }

  const now = new Date()
  await tx.subscription.create({
    data: {
      organizationId,
      planId: plan.id,
      status: effectiveDays > 0 ? 'trialing' : 'incomplete_expired',
      currentPeriodStart: now,
      currentPeriodEnd: new Date(now.getTime() + effectiveDays * 24 * 60 * 60 * 1000),
    },
  })
}
