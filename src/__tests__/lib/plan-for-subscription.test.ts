/**
 * Which plan a subscription grants.
 *
 * Extracted from getFeatures so getMaxOrganizations can decide across several
 * organisations from one query instead of one query each, and so these rules --
 * status, grace period, plan-name matching -- can be tested without a database.
 * They gate paid features, and were previously reachable only through a
 * database call.
 */
import { describe, expect, it } from 'vitest'
import { planForSubscription, type SubscriptionForPlan } from '@/lib/features'

const NOW = new Date('2026-08-28T12:00:00Z')
const daysFromNow = (days: number) => new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000)

function subscription(overrides: Partial<SubscriptionForPlan> = {}): SubscriptionForPlan {
  return {
    status: 'active',
    currentPeriodEnd: daysFromNow(10),
    plan: { name: 'Pro' },
    ...overrides,
  }
}

describe('planForSubscription', () => {
  it('gives no subscription the free plan', () => {
    expect(planForSubscription(null, NOW)).toBe('free')
  })

  it('grants the plan an active subscription pays for', () => {
    expect(planForSubscription(subscription(), NOW)).toBe('pro')
    expect(planForSubscription(subscription({ plan: { name: 'Enterprise' } }), NOW)).toBe(
      'enterprise'
    )
  })

  it('treats trialing as paid', () => {
    expect(planForSubscription(subscription({ status: 'trialing' }), NOW)).toBe('pro')
  })

  it.each([
    'past_due',
    'canceled',
    'unpaid',
    'incomplete',
    'paused',
  ])('drops a %s subscription to free', (status) => {
    expect(planForSubscription(subscription({ status }), NOW)).toBe('free')
  })

  describe('grace period', () => {
    // Defence in depth against a missed Stripe webhook: an active-looking
    // subscription whose period ended long ago should not keep granting
    // features.
    it('keeps an active subscription inside the grace window', () => {
      expect(planForSubscription(subscription({ currentPeriodEnd: daysFromNow(-1) }), NOW)).toBe(
        'pro'
      )
      expect(planForSubscription(subscription({ currentPeriodEnd: daysFromNow(-2.9) }), NOW)).toBe(
        'pro'
      )
    })

    it('drops it once the grace window has elapsed', () => {
      expect(planForSubscription(subscription({ currentPeriodEnd: daysFromNow(-3.1) }), NOW)).toBe(
        'free'
      )
    })

    it('ignores the window when no period end is recorded', () => {
      expect(planForSubscription(subscription({ currentPeriodEnd: null }), NOW)).toBe('pro')
    })
  })

  describe('plan-name matching', () => {
    it('is case-insensitive', () => {
      expect(planForSubscription(subscription({ plan: { name: 'PRO MONTHLY' } }), NOW)).toBe('pro')
      expect(planForSubscription(subscription({ plan: { name: 'enterprise annual' } }), NOW)).toBe(
        'enterprise'
      )
    })

    it('prefers enterprise when a name could match both', () => {
      // "Enterprise Pro" must not resolve to the cheaper plan.
      expect(planForSubscription(subscription({ plan: { name: 'Enterprise Pro' } }), NOW)).toBe(
        'enterprise'
      )
    })

    it('falls back to free for a plan name it does not recognise', () => {
      // A new plan added in Stripe but not here grants nothing rather than
      // everything, which is the safe direction.
      expect(planForSubscription(subscription({ plan: { name: 'Workshop Plus' } }), NOW)).toBe(
        'free'
      )
    })
  })
})
