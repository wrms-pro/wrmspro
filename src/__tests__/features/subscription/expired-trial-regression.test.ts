/**
 * WRMS Pro — Automated Regression Test Suite
 * Critical Fix Verification: 14-Day Free Trial Hard Expiration & Universal Mutation Guard
 *
 * Verifies:
 * 1. Default fail-closed mutation guard in withAuth: all operational mutations are
 *    blocked once the 14-day trial lapses when running in cloud mode.
 * 2. Exemptions via skipSubscriptionCheck: true for billing, settings read, and user account actions.
 * 3. Super admin bypass: super admins are never locked out of system actions.
 * 4. Lazy self-healing in isSubscriptionActive: lapsed local trials in the database
 *    are automatically transitioned to 'incomplete_expired' on access.
 * 5. Deterministic plan resolution and custom exception reporting.
 */

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'

const { mockPrisma } = vi.hoisted(() => {
  const mockPrisma = {
    subscription: {
      findUnique: vi.fn(),
      update: vi.fn(),
      findFirst: vi.fn(),
    },
    subscriptionPlan: {
      findFirst: vi.fn().mockResolvedValue({ id: 'plan_free' }),
      create: vi.fn().mockResolvedValue({ id: 'plan_free' }),
    },
    organizationMember: {
      findFirst: vi.fn().mockResolvedValue({ userId: 'user_123' }),
      count: vi.fn(),
    },
    appSetting: {
      upsert: vi.fn(),
      findMany: vi.fn(),
    },
  }
  return { mockPrisma }
})

vi.mock('@/lib/db', () => ({
  db: mockPrisma,
}))

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn((orgId, callback) => callback(mockPrisma)),
}))

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))

vi.mock('@/lib/cached-user', () => ({
  getCachedUserFlags: vi.fn(),
}))

vi.mock('@/lib/audit', () => ({
  logAuditAfterResponse: vi.fn(),
}))

vi.mock('@/lib/request-context', () => ({
  requestLogger: vi.fn().mockResolvedValue({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}))

vi.mock('@/lib/cron/check-subscriptions', () => ({
  expireLocalTrial: vi.fn().mockResolvedValue(undefined),
  mapStripeStatus: vi.fn(),
  resolveLicensePlan: vi.fn(),
}))

import { withAuth } from '@/lib/with-auth'
import {
  isSubscriptionActive,
  requireActiveSubscription,
  SubscriptionExpiredError,
} from '@/lib/features'
import * as cachedSession from '@/lib/cached-session'
import * as cachedUser from '@/lib/cached-user'

describe('14-Day Free Trial Hard Expiration & Universal Mutation Guard', () => {
  const originalEnv = process.env.WRMS_MODE

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.WRMS_MODE = 'cloud'
  })

  afterEach(() => {
    process.env.WRMS_MODE = originalEnv
  })

  describe('withAuth Universal Mutation Protection', () => {
    it('blocks operational mutations by default when 14-day trial has expired', async () => {
      vi.mocked(cachedSession.getCachedSession).mockResolvedValue({
        user: { id: 'user_123', email: 'test@workshop.com' },
        session: {} as any,
      })
      vi.mocked(cachedUser.getCachedUserFlags).mockResolvedValue({
        isSuperAdmin: false,
      } as any)
      vi.mocked(cachedSession.getCachedMembership).mockResolvedValue({
        organizationId: 'org_expired',
        role: 'owner',
        userId: 'user_123',
      } as any)

      // Mock expired subscription: period ended in past, status trialing
      mockPrisma.subscription.findUnique.mockResolvedValue({
        id: 'sub_exp',
        organizationId: 'org_expired',
        status: 'trialing',
        currentPeriodEnd: new Date(Date.now() - 3600_000), // 1 hour ago
        plan: { name: 'Starter' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      })

      const operationalAction = vi.fn().mockResolvedValue({ created: true })

      const result = await withAuth(operationalAction)

      expect(operationalAction).not.toHaveBeenCalled()
      expect(result.success).toBe(false)
      expect(result.code).toBe('AUTHORIZATION_ERROR')
      expect(result.error).toContain('Your 14-day free trial has expired')
      expect(result.error).toContain('Settings -> Subscription')
    })

    it('allows operational mutations when 14-day trial is active', async () => {
      vi.mocked(cachedSession.getCachedSession).mockResolvedValue({
        user: { id: 'user_123', email: 'test@workshop.com' },
        session: {} as any,
      })
      vi.mocked(cachedUser.getCachedUserFlags).mockResolvedValue({
        isSuperAdmin: false,
      } as any)
      vi.mocked(cachedSession.getCachedMembership).mockResolvedValue({
        organizationId: 'org_active',
        role: 'owner',
        userId: 'user_123',
      } as any)

      // Mock active subscription: period ends 7 days in future
      mockPrisma.subscription.findUnique.mockResolvedValue({
        id: 'sub_act',
        organizationId: 'org_active',
        status: 'trialing',
        currentPeriodEnd: new Date(Date.now() + 7 * 86400_000),
        plan: { name: 'Starter' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      })

      const operationalAction = vi.fn().mockResolvedValue({ id: 'work_order_1' })

      const result = await withAuth(operationalAction)

      expect(operationalAction).toHaveBeenCalled()
      expect(result.success).toBe(true)
      expect(result.data).toEqual({ id: 'work_order_1' })
    })

    it('allows non-operational actions when skipSubscriptionCheck: true is set even if trial is expired', async () => {
      vi.mocked(cachedSession.getCachedSession).mockResolvedValue({
        user: { id: 'user_123', email: 'test@workshop.com' },
        session: {} as any,
      })
      vi.mocked(cachedUser.getCachedUserFlags).mockResolvedValue({
        isSuperAdmin: false,
      } as any)
      vi.mocked(cachedSession.getCachedMembership).mockResolvedValue({
        organizationId: 'org_expired',
        role: 'owner',
        userId: 'user_123',
      } as any)

      mockPrisma.subscription.findUnique.mockResolvedValue({
        id: 'sub_exp',
        organizationId: 'org_expired',
        status: 'trialing',
        currentPeriodEnd: new Date(Date.now() - 3600_000),
        plan: { name: 'Starter' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      })

      const billingAction = vi
        .fn()
        .mockResolvedValue({ checkoutUrl: 'https://stripe.com/checkout' })

      const result = await withAuth(billingAction, { skipSubscriptionCheck: true })

      expect(billingAction).toHaveBeenCalled()
      expect(result.success).toBe(true)
      expect(result.data).toEqual({ checkoutUrl: 'https://stripe.com/checkout' })
    })

    it('allows super admin to execute actions regardless of organization subscription state', async () => {
      vi.mocked(cachedSession.getCachedSession).mockResolvedValue({
        user: { id: 'admin_123', email: 'admin@wrmspro.com.au' },
        session: {} as any,
      })
      vi.mocked(cachedUser.getCachedUserFlags).mockResolvedValue({
        isSuperAdmin: true,
      } as any)
      vi.mocked(cachedSession.getCachedMembership).mockResolvedValue({
        organizationId: 'org_expired',
        role: 'admin',
        userId: 'admin_123',
      } as any)

      mockPrisma.subscription.findUnique.mockResolvedValue({
        id: 'sub_exp',
        organizationId: 'org_expired',
        status: 'trialing',
        currentPeriodEnd: new Date(Date.now() - 3600_000),
        plan: { name: 'Starter' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      })

      const action = vi.fn().mockResolvedValue({ adminSuccess: true })

      const result = await withAuth(action)

      expect(action).toHaveBeenCalled()
      expect(result.success).toBe(true)
      expect(result.data).toEqual({ adminSuccess: true })
    })

    it('does not enforce subscription checks in self-hosted mode by default', async () => {
      process.env.WRMS_MODE = 'self-hosted'

      vi.mocked(cachedSession.getCachedSession).mockResolvedValue({
        user: { id: 'user_123', email: 'local@workshop.com' },
        session: {} as any,
      })
      vi.mocked(cachedUser.getCachedUserFlags).mockResolvedValue({
        isSuperAdmin: false,
      } as any)
      vi.mocked(cachedSession.getCachedMembership).mockResolvedValue({
        organizationId: 'org_local',
        role: 'owner',
        userId: 'user_123',
      } as any)

      const action = vi.fn().mockResolvedValue({ localWork: true })

      const result = await withAuth(action)

      expect(mockPrisma.subscription.findUnique).not.toHaveBeenCalled()
      expect(action).toHaveBeenCalled()
      expect(result.success).toBe(true)
    })
  })

  describe('Lazy Self-Healing Trial Expiration', () => {
    it('automatically downgrades lapsed trial to canceled and free tier when evaluated', async () => {
      const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000) // 1 day ago
      mockPrisma.subscription.findUnique.mockResolvedValue({
        id: 'sub_expired_1',
        organizationId: 'org_test_1',
        status: 'trialing',
        currentPeriodEnd: pastDate,
        plan: { name: 'Starter' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      })

      const active = await isSubscriptionActive('org_test_1')

      expect(active).toBe(false)
      expect(mockPrisma.subscription.update).toHaveBeenCalledWith({
        where: { id: 'sub_expired_1' },
        data: {
          status: 'canceled',
          planId: 'plan_free',
        },
      })
      expect(mockPrisma.appSetting.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { organizationId_key: { organizationId: 'org_test_1', key: 'license.plan' } },
          update: { value: 'free' },
        })
      )
    })

    it('does not trigger downgrade if the trial is still unexpired', async () => {
      const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7 days ahead
      mockPrisma.subscription.findUnique.mockResolvedValue({
        id: 'sub_active_1',
        organizationId: 'org_test_2',
        status: 'trialing',
        currentPeriodEnd: futureDate,
        plan: { name: 'Starter' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      })

      const active = await isSubscriptionActive('org_test_2')

      expect(active).toBe(true)
      expect(mockPrisma.subscription.update).not.toHaveBeenCalled()
    })
  })

  describe('requireActiveSubscription Entitlement Guard', () => {
    it('throws SubscriptionExpiredError with custom action description when subscription is inactive', async () => {
      mockPrisma.subscription.findUnique.mockResolvedValue({
        id: 'sub_exp',
        organizationId: 'org_test_3',
        status: 'trialing',
        currentPeriodEnd: new Date(Date.now() - 3600_000),
        plan: { name: 'Starter' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      })

      await expect(
        requireActiveSubscription('org_test_3', 'create new work orders')
      ).rejects.toThrow(SubscriptionExpiredError)

      await expect(
        requireActiveSubscription('org_test_3', 'create new work orders')
      ).rejects.toThrow('An active subscription is required to create new work orders')
    })
  })
})
