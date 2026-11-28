/**
 * Which plan a subscription grants.
 *
 * Extracted from getFeatures so getMaxOrganizations can judge several
 * organisations' subscriptions with one copy of the rules, and so these rules --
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
    plan: { name: 'Starter' },
    extraUsers: 0,
    ...overrides,
  }
}

describe('planForSubscription', () => {
  it('gives no subscription the free plan', () => {
    expect(planForSubscription(null, NOW)).toBe('free')
  })

  it('grants the plan an active subscription pays for', () => {
    expect(planForSubscription(subscription(), NOW)).toBe('starter')
    expect(planForSubscription(subscription({ plan: { name: 'Large' } }), NOW)).toBe('large')
  })

  it('treats trialing as paid', () => {
    expect(planForSubscription(subscription({ status: 'trialing' }), NOW)).toBe('starter')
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
        'starter'
      )
      expect(planForSubscription(subscription({ currentPeriodEnd: daysFromNow(-2.9) }), NOW)).toBe(
        'starter'
      )
    })

    it('drops it once the grace window has elapsed', () => {
      expect(planForSubscription(subscription({ currentPeriodEnd: daysFromNow(-3.1) }), NOW)).toBe(
        'free'
      )
    })

    it('ignores the window when no period end is recorded', () => {
      expect(planForSubscription(subscription({ currentPeriodEnd: null }), NOW)).toBe('starter')
    })
  })

  describe('plan-name matching', () => {
    it('is case-insensitive', () => {
      expect(planForSubscription(subscription({ plan: { name: 'STARTER MONTHLY' } }), NOW)).toBe(
        'starter'
      )
      expect(planForSubscription(subscription({ plan: { name: 'large annual' } }), NOW)).toBe(
        'large'
      )
    })

    it('prefers large when a name could match both large and team', () => {
      expect(planForSubscription(subscription({ plan: { name: 'Large Team' } }), NOW)).toBe('large')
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
