/**
 * WRMS Pro plan pricing: the one source of truth.
 *
 * These figures are locked business values. They used to be written out
 * separately on the homepage, the pricing page, the in-app upgrade page, the
 * Stripe subscription webhook and both onboarding actions -- six copies that
 * agreed only because nobody had edited one yet (the upgrade page had already
 * drifted, calling the Large plan "Enterprise"). Everything reads them from
 * here now, and src/__tests__/lib/pricing-locked.test.ts fails if a figure
 * changes or a new literal copy appears.
 *
 * Prices are AUD per month. `annualMonthly` is the per-month price when billed
 * annually.
 */
export const PLAN_PRICING = {
  starter: { name: 'Starter', monthly: 85, annualMonthly: 68, users: 1 },
  small: { name: 'Small', monthly: 115, annualMonthly: 92, users: 3 },
  team: { name: 'Team', monthly: 150, annualMonthly: 120, users: 6 },
  large: { name: 'Large', monthly: 250, annualMonthly: 200, users: 15 },
} as const

export type PricedPlan = keyof typeof PLAN_PRICING

/** Plans in display order, cheapest first. */
export const PRICED_PLANS: readonly PricedPlan[] = ['starter', 'small', 'team', 'large']

export function isPricedPlan(value: string): value is PricedPlan {
  return Object.hasOwn(PLAN_PRICING, value)
}
