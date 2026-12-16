import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockTx, mockDb, mockStripe } = vi.hoisted(() => {
  const mockTx = {
    subscription: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      upsert: vi.fn(),
      updateMany: vi.fn(),
    },
    organizationMember: {
      findFirst: vi.fn(),
    },
    appSetting: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
  }
  const mockDb = {
    organization: { findMany: vi.fn() },
    subscription: { findFirst: vi.fn() },
    subscriptionPlan: { findFirst: vi.fn(), create: vi.fn() },
    organizationMember: { findFirst: vi.fn(), count: vi.fn() },
    appSetting: { findUnique: vi.fn() },
  }
  const mockStripe = {
    webhooks: { constructEvent: vi.fn() },
    subscriptions: { retrieve: vi.fn() },
  }
  return { mockTx, mockDb, mockStripe }
})

vi.mock('@/lib/db', () => ({ db: mockDb }))
vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn(async (_orgId: string, fn: (tx: typeof mockTx) => Promise<unknown>) =>
    fn(mockTx)
  ),
}))
vi.mock('@/lib/stripe-config', () => ({
  getStripeClient: vi.fn(async () => mockStripe),
  getStripeConfig: vi.fn(async () => ({
    webhookSecret: 'whsec_test',
    prices: { starter: { monthly: 'price_starter_m', yearly: 'price_starter_y' } },
  })),
}))
vi.mock('@/lib/subscription-plans', () => ({
  planRecordFor: vi.fn(async () => ({ id: 'plan_starter' })),
  summariseStripeSubscription: vi.fn(
    (sub: { status: string; metadata?: Record<string, string> }) => ({
      plan: sub.metadata?.plan ?? 'starter',
      interval: 'month',
      extraUsers: 0,
      currentPeriodStart: new Date('2026-12-16T00:00:00Z'),
      currentPeriodEnd: new Date('2027-01-16T00:00:00Z'),
    })
  ),
}))
vi.mock('@/lib/request-context', () => ({
  requestLogger: vi.fn(async () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  })),
}))

import { POST as subscriptionWebhookPost } from '@/app/api/webhooks/subscription/route'
import {
  isSubscriptionActive,
  planForSubscription,
  requireActiveSubscription,
  TRIAL_DAYS,
} from '@/lib/features'
import { trialEndsAt } from '@/lib/trial'

describe('14-Day Trial Lifecycle & Stripe Subscription Webhooks', () => {
  const originalMode = process.env.WRMS_MODE

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.WRMS_MODE = 'cloud'
  })

  afterEach(() => {
    vi.useRealTimers()
    process.env.WRMS_MODE = originalMode
  })

  it('starts a 14-day trial that allows now+13d and blocks now+14d+1min', async () => {
    expect(TRIAL_DAYS).toBe(14)
    const start = new Date('2026-12-01T00:00:00Z')
    const ends = trialEndsAt(start)

    const trialSub = {
      id: 'sub-trial-1',
      status: 'trialing',
      currentPeriodStart: start,
      currentPeriodEnd: ends,
      extraUsers: 0,
      plan: { id: 'plan-starter', name: 'Starter', price: 85, maxMembers: 1, interval: 'month' },
    }

    // Day 13: allowed
    const day13 = new Date(start.getTime() + 13 * 24 * 60 * 60 * 1000)
    expect(planForSubscription(trialSub, day13)).toBe('starter')

    vi.useFakeTimers()
    vi.setSystemTime(day13)
    mockTx.subscription.findUnique.mockResolvedValue(trialSub)
    expect(await isSubscriptionActive('org-1', day13)).toBe(true)
    await expect(requireActiveSubscription('org-1', 'create a work order')).resolves.toBeUndefined()

    // Day 14 + 1 minute: zero grace period on trial -> blocked & downgraded
    const day14Plus1Min = new Date(ends.getTime() + 60_000)
    vi.setSystemTime(day14Plus1Min)
    expect(planForSubscription(trialSub, day14Plus1Min)).toBe('free')

    mockDb.subscriptionPlan.findFirst.mockResolvedValue({ id: 'plan_free' })
    mockDb.organizationMember.findFirst.mockResolvedValue({ userId: 'usr-owner' })
    mockTx.subscription.update.mockResolvedValue({})
    mockTx.appSetting.upsert.mockResolvedValue({})

    expect(await isSubscriptionActive('org-1', day14Plus1Min)).toBe(false)
    await expect(requireActiveSubscription('org-1', 'create a work order')).rejects.toThrow(
      /trial has expired/i
    )
    expect(mockTx.subscription.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: 'canceled', planId: 'plan_free' },
      })
    )
  })

  it('Stripe webhook flips trialing -> active on checkout.session.completed and downgrades on deleted', async () => {
    // 1. checkout.session.completed upgrades trial -> active
    mockStripe.webhooks.constructEvent.mockReturnValueOnce({
      type: 'checkout.session.completed',
      data: {
        object: {
          metadata: {
            type: 'subscription',
            organizationId: 'org-1',
            plan: 'starter',
            extraUsers: '0',
          },
          subscription: 'sub_stripe_123',
        },
      },
    })
    mockStripe.subscriptions.retrieve.mockResolvedValueOnce({
      id: 'sub_stripe_123',
      status: 'active',
      customer: 'cus_123',
      metadata: { organizationId: 'org-1', plan: 'starter' },
      items: { data: [{ current_period_start: 1797379200, current_period_end: 1800057600 }] },
    })
    mockTx.organizationMember.findFirst.mockResolvedValueOnce({ userId: 'usr-owner' })

    const upgradeRes = await subscriptionWebhookPost(
      new Request('https://www.wrmspro.com.au/api/webhooks/subscription', {
        method: 'POST',
        headers: { 'stripe-signature': 'sig_ok' },
        body: '{}',
      })
    )
    expect(upgradeRes.status).toBe(200)
    expect(mockTx.subscription.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          status: 'active',
          stripeSubscriptionId: 'sub_stripe_123',
        }),
      })
    )

    // 2. customer.subscription.deleted downgrades back to plan_free
    mockStripe.webhooks.constructEvent.mockReturnValueOnce({
      type: 'customer.subscription.deleted',
      data: {
        object: {
          id: 'sub_stripe_123',
          status: 'canceled',
          metadata: { organizationId: 'org-1' },
        },
      },
    })
    mockTx.subscription.findFirst.mockResolvedValueOnce({
      id: 'sub-trial-1',
      organizationId: 'org-1',
    })
    mockDb.subscriptionPlan.findFirst.mockResolvedValueOnce({ id: 'plan_free' })
    mockDb.organizationMember.findFirst.mockResolvedValueOnce({ userId: 'usr-owner' })

    const cancelRes = await subscriptionWebhookPost(
      new Request('https://www.wrmspro.com.au/api/webhooks/subscription', {
        method: 'POST',
        headers: { 'stripe-signature': 'sig_ok' },
        body: '{}',
      })
    )
    expect(cancelRes.status).toBe(200)
    expect(mockTx.subscription.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sub-trial-1' },
        data: { status: 'canceled', planId: 'plan_free' },
      })
    )
  })
})
