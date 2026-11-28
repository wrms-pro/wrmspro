import type Stripe from 'stripe'
import { db } from '@/lib/db'
import { PLAN_PRICING, PRICED_PLANS, type PricedPlan } from '@/lib/pricing'
import type { StripeConfig } from '@/lib/stripe-config'

/**
 * The one mapping between Stripe prices and WRMS Pro plans.
 *
 * Which features a workshop gets is decided from its plan record's *name*
 * (planForSubscription matches "starter", "small", "team", "large"). Every
 * writer of that record used to spell it itself: the upgrade route created
 * the top plan as "Enterprise" -- a name that matches nothing, so a workshop
 * that paid for the upgrade was given the free plan -- and plan changes made
 * in Stripe's billing portal were never recorded at all. All of them go
 * through here now.
 */

export type BillingInterval = 'month' | 'year'

export function isBillingInterval(value: unknown): value is BillingInterval {
  return value === 'month' || value === 'year'
}

export function priceIdForPlan(
  plan: PricedPlan,
  config: StripeConfig,
  interval: BillingInterval = 'month'
): string {
  if (interval === 'year') {
    switch (plan) {
      case 'starter':
        return config.starterAnnualPriceId
      case 'small':
        return config.smallAnnualPriceId
      case 'team':
        return config.teamAnnualPriceId
      case 'large':
        return config.largeAnnualPriceId
    }
  }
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

/** The extra-seat price for an interval; Stripe cannot mix intervals in one subscription. */
export function extraUserPriceIdFor(config: StripeConfig, interval: BillingInterval): string {
  return interval === 'year' ? config.extraUserAnnualPriceId : config.extraUserPriceId
}

/**
 * Annual billing is offered only when every plan has a yearly price. Offering
 * it for some plans would show a workshop prices it cannot buy.
 */
export function annualBillingAvailable(config: StripeConfig): boolean {
  return PRICED_PLANS.every((plan) => Boolean(priceIdForPlan(plan, config, 'year')))
}

/** The plan and interval a price belongs to, or null when it is not one of ours. */
export function planForPriceId(
  priceId: string | null | undefined,
  config: StripeConfig
): PricedPlan | null {
  return planAndIntervalForPriceId(priceId, config)?.plan ?? null
}

export function planAndIntervalForPriceId(
  priceId: string | null | undefined,
  config: StripeConfig
): { plan: PricedPlan; interval: BillingInterval } | null {
  if (!priceId) return null
  for (const interval of ['month', 'year'] as const) {
    const plan = PRICED_PLANS.find((p) => priceIdForPlan(p, config, interval) === priceId)
    if (plan) return { plan, interval }
  }
  return null
}

/** The plan record for a priced plan, named so planForSubscription recognises it. */
export async function planRecordFor(
  plan: PricedPlan,
  config: StripeConfig,
  interval: BillingInterval = 'month'
) {
  const pricing = PLAN_PRICING[plan]
  const stripePriceId = priceIdForPlan(plan, config, interval) || null
  const data = {
    name: pricing.name,
    price: interval === 'year' ? pricing.annualMonthly * 12 : pricing.monthly,
    interval,
    maxMembers: pricing.users,
  }

  if (stripePriceId) {
    return db.subscriptionPlan.upsert({
      where: { stripePriceId },
      create: { ...data, stripePriceId },
      update: data,
    })
  }
  // No price configured (a local or misconfigured install): reuse one record
  // per plan and interval rather than creating a new row on every event.
  const existing = await db.subscriptionPlan.findFirst({
    where: { name: pricing.name, interval, stripePriceId: null },
  })
  return existing ?? db.subscriptionPlan.create({ data: { ...data, stripePriceId: null } })
}

export type StripeSubscriptionSummary = {
  /** The plan the base item is on, or null when its price is not one of ours. */
  plan: PricedPlan | null
  /** Monthly or yearly, from the base item's price. */
  interval: BillingInterval
  /** Purchased extra seats, or null when no extra-seat price is configured. */
  extraUsers: number | null
  currentPeriodStart: Date | null
  currentPeriodEnd: Date | null
}

/** What a Stripe subscription is for, read from its items. */
export function summariseStripeSubscription(
  subscription: Pick<Stripe.Subscription, 'items'>,
  config: StripeConfig
): StripeSubscriptionSummary {
  const items = subscription.items.data
  const base = items.find((item) => planAndIntervalForPriceId(item.price?.id, config)) ?? items[0]
  const match = planAndIntervalForPriceId(base?.price?.id, config)
  const seatPrices = [config.extraUserPriceId, config.extraUserAnnualPriceId].filter(Boolean)
  const extra = items.find((item) => item.price?.id && seatPrices.includes(item.price.id))

  return {
    plan: match?.plan ?? null,
    interval: match?.interval ?? 'month',
    extraUsers: seatPrices.length > 0 ? (extra?.quantity ?? 0) : null,
    currentPeriodStart: base?.current_period_start
      ? new Date(base.current_period_start * 1000)
      : null,
    currentPeriodEnd: base?.current_period_end ? new Date(base.current_period_end * 1000) : null,
  }
}

/**
 * Subscription statuses that are still a live Stripe subscription. A workshop
 * in one of these must change plan on it, never start a second one: a second
 * checkout creates a second subscription, the app forgets the first, and
 * Stripe keeps charging for both.
 */
export const LIVE_STRIPE_STATUSES: readonly string[] = [
  'active',
  'trialing',
  'past_due',
  'unpaid',
  'incomplete',
]
