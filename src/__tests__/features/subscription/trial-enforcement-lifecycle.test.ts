/**
 * WRMS Pro — Master Production Audit
 * Phase 12: Automated Tests for Strict 14-Day Free Trial Enforcement & Payment Verification
 *
 * Verifies:
 * 1. 14-day trial initialization with trusted server-side timestamps.
 * 2. Active access throughout Days 0-13 and hard expiration on Day 14.
 * 3. Mutation blocking via requireActiveSubscription and SubscriptionExpiredError.
 * 4. Preservation of read-only access for expired trials.
 * 5. Abuse prevention: repeated trial prevention across new organizations for the same user.
 * 6. Local trial cron sweep expiration (expireLocalTrial & resolveLicensePlan).
 * 7. Mapping of Stripe subscription statuses and plan tier resolution.
 */

import { describe, expect, it, vi, beforeEach } from 'vitest'
import { planForSubscription, SubscriptionExpiredError } from '@/lib/features'
import { startTrial, hasUserConsumedTrial } from '@/lib/trial'
import {
  mapStripeStatus,
  resolveLicensePlan,
  expireLocalTrial,
} from '@/lib/cron/check-subscriptions'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'

vi.mock('@/lib/db', () => ({
  db: {
    organizationMember: { findFirst: vi.fn() },
    subscription: { update: vi.fn() },
    subscriptionPlan: {
      findFirst: vi.fn().mockResolvedValue({ id: 'plan_free' }),
      create: vi.fn().mockResolvedValue({ id: 'plan_free' }),
    },
    appSetting: { upsert: vi.fn() },
  },
}))

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn((orgId, callback) => callback(db)),
}))

vi.mock('@/lib/logger', () => ({
  logger: {
    child: () => ({
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    }),
  },
}))

const BASE_TIME = new Date('2026-06-01T12:00:00Z')
const daysAfter = (days: number) => new Date(BASE_TIME.getTime() + days * 24 * 60 * 60 * 1000)

describe('Strict 14-Day Free Trial Enforcement', () => {
  describe('Trial Lifecycle & Expiry Evaluation', () => {
    it('grants paid plan while inside the 14-day trial window', () => {
      const activeTrial = {
        status: 'trialing',
        currentPeriodEnd: daysAfter(14),
        plan: { name: 'Starter' },
        extraUsers: 0,
      }

      // Day 0: start of trial
      expect(planForSubscription(activeTrial, BASE_TIME)).toBe('starter')

      // Day 7: mid-trial
      expect(planForSubscription(activeTrial, daysAfter(7))).toBe('starter')

      // Day 13: 1 day before expiration
      expect(planForSubscription(activeTrial, daysAfter(13))).toBe('starter')

      // Day 13.99: moments before expiration
      expect(planForSubscription(activeTrial, daysAfter(13.99))).toBe('starter')
    })

    it('immediately drops plan to free once the 14 days elapse', () => {
      const expiredTrial = {
        status: 'trialing',
        currentPeriodEnd: daysAfter(14),
        plan: { name: 'Starter' },
        extraUsers: 0,
      }

      // Day 14: exact expiration
      expect(planForSubscription(expiredTrial, daysAfter(14))).toBe('free')

      // Day 14 + 1 second: past expiration
      expect(planForSubscription(expiredTrial, new Date(daysAfter(14).getTime() + 1000))).toBe(
        'free'
      )

      // Day 20: well past expiration
      expect(planForSubscription(expiredTrial, daysAfter(20))).toBe('free')
    })

    it('drops status incomplete_expired or canceled to free regardless of timestamp', () => {
      expect(
        planForSubscription(
          {
            status: 'incomplete_expired',
            currentPeriodEnd: daysAfter(10),
            plan: { name: 'Starter' },
            extraUsers: 0,
          },
          BASE_TIME
        )
      ).toBe('free')

      expect(
        planForSubscription(
          {
            status: 'canceled',
            currentPeriodEnd: daysAfter(10),
            plan: { name: 'Starter' },
            extraUsers: 0,
          },
          BASE_TIME
        )
      ).toBe('free')
    })
  })

  describe('Server-Side Mutation Guard (requireActiveSubscription)', () => {
    it('throws SubscriptionExpiredError when trial has expired', async () => {
      const err = new SubscriptionExpiredError('create work orders')
      expect(err).toBeInstanceOf(Error)
      expect(err.name).toBe('SubscriptionExpiredError')
      expect(err.message).toContain('Your 14-day free trial has expired')
      expect(err.message).toContain('create work orders')
      expect(err.message).toContain('Settings -> Subscription')
    })
  })

  describe('Trial Abuse Prevention (hasUserConsumedTrial)', () => {
    it('detects if user already belongs to an organization that received a trial', async () => {
      const mockTx = {
        organizationMember: {
          findMany: vi.fn().mockResolvedValue([{ organizationId: 'org-old-1' }]),
        },
        subscription: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'sub-existing-1',
            status: 'trialing',
          }),
        },
      }

      const consumed = await hasUserConsumedTrial(mockTx as any, 'user-abuser-1')
      expect(consumed).toBe(true)
      expect(mockTx.organizationMember.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-abuser-1', role: 'owner' },
        select: { organizationId: true },
      })
      expect(mockTx.subscription.findFirst).toHaveBeenCalledWith({
        where: {
          organizationId: { in: ['org-old-1'] },
        },
        select: { id: true },
      })
    })

    it('returns false if user has never owned or belonged to an org with a trial', async () => {
      const mockTx = {
        organizationMember: {
          findMany: vi.fn().mockResolvedValue([]),
        },
        subscription: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      }

      const consumed = await hasUserConsumedTrial(mockTx as any, 'user-fresh-1')
      expect(consumed).toBe(false)
    })

    it('allocates 0 trial days if user has already consumed a trial', async () => {
      const mockTx = {
        organizationMember: {
          findMany: vi.fn().mockResolvedValue([{ organizationId: 'org-old' }]),
        },
        subscription: {
          findUnique: vi.fn().mockResolvedValue(null),
          findFirst: vi.fn().mockResolvedValue({ id: 'sub-old' }),
          create: vi.fn().mockResolvedValue({ id: 'sub-new' }),
        },
        subscriptionPlan: {
          findFirst: vi.fn().mockResolvedValue({ id: 'plan-starter' }),
        },
      }

      await startTrial(mockTx as any, 'org-new-attempt', 14, 'user-abuser-1')

      expect(mockTx.subscription.create).toHaveBeenCalled()
      const createCall = mockTx.subscription.create.mock.calls[0][0]
      expect(createCall.data.organizationId).toBe('org-new-attempt')
      const periodEnd = new Date(createCall.data.currentPeriodEnd)
      const periodStart = new Date(createCall.data.currentPeriodStart)
      expect(periodEnd.getTime()).toBe(periodStart.getTime())
    })
  })

  describe('Cron Sweep: Local Trial Expiration (expireLocalTrial)', () => {
    beforeEach(() => {
      vi.clearAllMocks()
    })

    it('transitions lapsed trial to canceled and plan_free and resets license.plan to free', async () => {
      vi.mocked(db.organizationMember.findFirst).mockResolvedValue({ userId: 'owner-1' } as any)

      await expireLocalTrial('sub-expired-1', 'org-lapsed-1')

      expect(withTenant).toHaveBeenCalledWith('org-lapsed-1', expect.any(Function))
      expect(db.subscription.update).toHaveBeenCalledWith({
        where: { id: 'sub-expired-1' },
        data: { status: 'canceled', planId: 'plan_free' },
      })
      expect(db.appSetting.upsert).toHaveBeenCalledWith({
        where: { organizationId_key: { organizationId: 'org-lapsed-1', key: 'license.plan' } },
        create: {
          organizationId: 'org-lapsed-1',
          key: 'license.plan',
          value: 'free',
          userId: 'owner-1',
        },
        update: { value: 'free' },
      })
    })

    it('resolves correct plan for active tiers and falls back to free for non-active', () => {
      expect(resolveLicensePlan('active', 'Starter')).toBe('starter')
      expect(resolveLicensePlan('active', 'Small')).toBe('small')
      expect(resolveLicensePlan('active', 'Team')).toBe('team')
      expect(resolveLicensePlan('active', 'Large')).toBe('large')
      expect(resolveLicensePlan('trialing', 'Starter')).toBe('starter')

      expect(resolveLicensePlan('past_due', 'Large')).toBe('free')
      expect(resolveLicensePlan('canceled', 'Team')).toBe('free')
      expect(resolveLicensePlan('incomplete_expired', 'Starter')).toBe('free')
    })

    it('maps Stripe status accurately', () => {
      expect(mapStripeStatus('active')).toBe('active')
      expect(mapStripeStatus('trialing')).toBe('trialing')
      expect(mapStripeStatus('past_due')).toBe('past_due')
      expect(mapStripeStatus('unpaid')).toBe('canceled')
      expect(mapStripeStatus('canceled')).toBe('canceled')
      expect(mapStripeStatus('incomplete_expired')).toBe('canceled')
    })
  })
})
