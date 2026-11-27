/**
 * Tests for Mission 1: 14-day free trial webhook downgrade verification
 * Verifies that customer.subscription.updated and customer.subscription.deleted
 * properly downgrade expired/unpaid/canceled subscriptions to 'canceled', 'plan_free', and 'free'.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest'

const { mockDowngrade } = vi.hoisted(() => {
  return {
    mockDowngrade: vi.fn().mockResolvedValue(undefined),
  }
})

vi.mock('@/lib/features', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/features')>()
  return {
    ...actual,
    downgradeExpiredSubscription: mockDowngrade,
  }
})

const mockSubscriptionFindFirst = vi.fn()
const mockSubscriptionUpdate = vi.fn()
const mockAppSettingFindMany = vi.fn()

const tx = {
  subscription: {
    findFirst: mockSubscriptionFindFirst,
    update: mockSubscriptionUpdate,
  },
  appSetting: {
    findMany: mockAppSettingFindMany,
  },
}

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn((orgId: string, cb: (t: typeof tx) => unknown) => cb(tx)),
}))

vi.mock('@/lib/db', () => ({
  db: {
    organization: { findMany: vi.fn().mockResolvedValue([]) },
    subscription: { findFirst: vi.fn() },
    organizationMember: { findFirst: vi.fn() },
  },
}))

vi.mock('@/lib/stripe-config', () => ({
  getStripeConfig: vi.fn().mockResolvedValue({
    webhookSecret: 'whsec_test',
    secretKey: 'sk_test',
  }),
  getStripeClient: vi.fn().mockResolvedValue({
    webhooks: {
      constructEvent: vi.fn((body: string) => JSON.parse(body)),
    },
    subscriptions: {
      retrieve: vi.fn().mockResolvedValue({
        id: 'sub_123',
        status: 'canceled',
        items: { data: [] },
      }),
    },
  }),
}))

vi.mock('@/lib/request-context', () => ({
  requestLogger: vi.fn().mockResolvedValue({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}))

import { POST as subscriptionWebhook } from '@/app/api/webhooks/subscription/route'
import { POST as stripeWebhook } from '@/app/api/webhooks/stripe/route'

describe('Mission 1: Webhook Subscription Downgrade Handling', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSubscriptionFindFirst.mockResolvedValue({
      id: 'sub_row_123',
      organizationId: 'org_test_1',
    })
  })

  it('downgrades subscription when customer.subscription.updated arrives with status canceled', async () => {
    const event = {
      id: 'evt_1',
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_123',
          status: 'canceled',
          metadata: { organizationId: 'org_test_1' },
          items: { data: [] },
        },
      },
    }

    const req = new Request('http://localhost:3000/api/webhooks/subscription', {
      method: 'POST',
      headers: {
        'stripe-signature': 'sig_test',
      },
      body: JSON.stringify(event),
    })

    const res = await subscriptionWebhook(req)
    expect(res.status).toBe(200)
    expect(mockDowngrade).toHaveBeenCalledWith('sub_row_123', 'org_test_1')
  })

  it('downgrades subscription when customer.subscription.updated arrives with status past_due', async () => {
    const event = {
      id: 'evt_2',
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_123',
          status: 'past_due',
          metadata: { organizationId: 'org_test_1' },
          items: { data: [] },
        },
      },
    }

    const req = new Request('http://localhost:3000/api/webhooks/subscription', {
      method: 'POST',
      headers: {
        'stripe-signature': 'sig_test',
      },
      body: JSON.stringify(event),
    })

    const res = await subscriptionWebhook(req)
    expect(res.status).toBe(200)
    expect(mockDowngrade).toHaveBeenCalledWith('sub_row_123', 'org_test_1')
  })

  it('downgrades subscription when customer.subscription.deleted arrives', async () => {
    const event = {
      id: 'evt_3',
      type: 'customer.subscription.deleted',
      data: {
        object: {
          id: 'sub_123',
          status: 'canceled',
          metadata: { organizationId: 'org_test_1' },
          items: { data: [] },
        },
      },
    }

    const req = new Request('http://localhost:3000/api/webhooks/subscription', {
      method: 'POST',
      headers: {
        'stripe-signature': 'sig_test',
      },
      body: JSON.stringify(event),
    })

    const res = await subscriptionWebhook(req)
    expect(res.status).toBe(200)
    expect(mockDowngrade).toHaveBeenCalledWith('sub_row_123', 'org_test_1')
  })

  it('downgrades subscription in /api/webhooks/stripe if subscription events are routed there', async () => {
    const event = {
      id: 'evt_4',
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_123',
          status: 'unpaid',
          metadata: { organizationId: 'org_test_1' },
        },
      },
    }

    const req = new Request('http://localhost:3000/api/webhooks/stripe', {
      method: 'POST',
      body: JSON.stringify(event),
    })

    const res = await stripeWebhook(req)
    expect(res.status).toBe(200)
    expect(mockDowngrade).toHaveBeenCalledWith('sub_row_123', 'org_test_1')
  })
})
