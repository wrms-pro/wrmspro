/**
 * Granting a workshop a plan from the admin panel.
 *
 * What a workshop can use is decided by planForSubscription from its
 * subscription row alone, so these tests feed what the action wrote back
 * through that function: a grant that writes a row the paywall reads as
 * "free" would look like success in the admin panel and lock the client out.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { planForSubscription } from '@/lib/features'

type Plan = { id: string; name: string; interval: string; isActive: boolean }
type Sub = {
  id: string
  planId: string
  status: string
  currentPeriodEnd: Date | null
  stripeSubscriptionId: string | null
}

const state: {
  plans: Plan[]
  subscription: Sub | null
  licensePlan: string | null
} = { plans: [], subscription: null, licensePlan: null }

const tx = {
  subscription: {
    upsert: vi.fn(async ({ create, update }: { create: Omit<Sub, 'id'>; update: Partial<Sub> }) => {
      state.subscription = state.subscription
        ? { ...state.subscription, ...update }
        : { id: 'sub_1', stripeSubscriptionId: null, ...create }
      return state.subscription
    }),
    findUnique: vi.fn(async () => state.subscription),
    update: vi.fn(async ({ data }: { data: Partial<Sub> }) => {
      state.subscription = { ...(state.subscription as Sub), ...data }
      return state.subscription
    }),
  },
  appSetting: {
    upsert: vi.fn(
      async ({ create, update }: { create: { value: string }; update: { value: string } }) => {
        state.licensePlan = state.licensePlan === null ? create.value : update.value
      }
    ),
  },
}

vi.mock('@/lib/db', () => ({
  db: {
    organization: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === 'org_1' ? { id: 'org_1', name: 'Autolink' } : null,
    },
    organizationMember: {
      findMany: async () => [{ userId: 'owner_1', role: 'owner' }],
    },
    subscriptionPlan: {
      findMany: async ({ where }: { where: { name: { contains: string } } }) =>
        state.plans.filter((p) => p.name.toLowerCase().includes(where.name.contains)),
      create: vi.fn(async ({ data }: { data: { name: string; interval: string } }) => {
        const plan = {
          id: `plan_${data.name}`,
          name: data.name,
          interval: data.interval,
          isActive: true,
        }
        state.plans.push(plan)
        return plan
      }),
    },
  },
}))
vi.mock('@/lib/tenant-db', () => ({
  withTenant: async (_org: string, work: (t: typeof tx) => Promise<unknown>) => work(tx),
}))
vi.mock('@/lib/with-super-admin', () => ({
  withSuperAdmin: async (fn: (ctx: { userId: string }) => Promise<unknown>) => {
    try {
      return { success: true, data: await fn({ userId: 'admin_1' }) }
    } catch (error) {
      return { success: false, error: (error as Error).message }
    }
  },
}))

const { grantOrganizationAccess, revokeOrganizationAccess } = await import(
  '@/features/admin/Actions/grantOrganizationAccess'
)

/** What the workshop gets now, from the row the action left behind. */
function grantedPlan(now = new Date()) {
  const sub = state.subscription
  if (!sub) return 'free'
  const plan = state.plans.find((p) => p.id === sub.planId)
  return planForSubscription({ ...sub, extraUsers: 0, plan: { name: plan?.name ?? '' } }, now)
}

beforeEach(() => {
  state.plans = [
    { id: 'plan_starter', name: 'Starter', interval: 'month', isActive: true },
    { id: 'plan_large_year', name: 'Large', interval: 'year', isActive: true },
    { id: 'plan_large', name: 'Large', interval: 'month', isActive: true },
  ]
  state.subscription = null
  state.licensePlan = null
  vi.clearAllMocks()
})

describe('granting access', () => {
  it('gives a workshop with no subscription the chosen plan, for good', async () => {
    const result = await grantOrganizationAccess({
      organizationId: 'org_1',
      plan: 'large',
      duration: 'forever',
    })
    expect(result.success).toBe(true)
    expect(state.subscription?.planId).toBe('plan_large')
    expect(state.subscription?.currentPeriodEnd).toBeNull()
    expect(state.licensePlan).toBe('large')
    // Years from now it still reads as Large.
    expect(grantedPlan(new Date(Date.now() + 10 * 365 * 86_400_000))).toBe('large')
  })

  it('turns a trial into the granted plan', async () => {
    state.subscription = {
      id: 'sub_1',
      planId: 'plan_starter',
      status: 'trialing',
      currentPeriodEnd: new Date(Date.now() - 86_400_000),
      stripeSubscriptionId: null,
    }
    await grantOrganizationAccess({ organizationId: 'org_1', plan: 'large', duration: 'forever' })
    expect(state.subscription?.status).toBe('active')
    expect(grantedPlan()).toBe('large')
  })

  it('ends a time-limited grant when its period (and grace) is over', async () => {
    await grantOrganizationAccess({ organizationId: 'org_1', plan: 'large', duration: '1m' })
    const end = state.subscription?.currentPeriodEnd as Date
    expect(end).toBeInstanceOf(Date)
    expect(grantedPlan(new Date(end.getTime() - 86_400_000))).toBe('large')
    expect(grantedPlan(new Date(end.getTime() + 4 * 86_400_000))).toBe('free')
  })

  it('creates the plan record when nobody has bought that plan yet', async () => {
    state.plans = state.plans.filter((p) => p.name !== 'Large')
    const result = await grantOrganizationAccess({
      organizationId: 'org_1',
      plan: 'large',
      duration: 'forever',
    })
    expect(result.success).toBe(true)
    expect(grantedPlan()).toBe('large')
  })

  it('keeps the Stripe ids of a paying workshop', async () => {
    state.subscription = {
      id: 'sub_1',
      planId: 'plan_starter',
      status: 'active',
      currentPeriodEnd: new Date(Date.now() + 86_400_000),
      stripeSubscriptionId: 'sub_stripe',
    }
    await grantOrganizationAccess({ organizationId: 'org_1', plan: 'team', duration: 'forever' })
    expect(state.subscription?.stripeSubscriptionId).toBe('sub_stripe')
  })

  it('refuses an unknown workshop', async () => {
    const result = await grantOrganizationAccess({
      organizationId: 'nope',
      plan: 'large',
      duration: 'forever',
    })
    expect(result.success).toBe(false)
    expect(!result.success && result.error).toBe('Organization not found')
    expect(state.subscription).toBeNull()
  })

  it('refuses a plan or duration outside the list', async () => {
    const bad = await grantOrganizationAccess({
      organizationId: 'org_1',
      plan: 'white-label' as 'large',
      duration: 'forever',
    })
    expect(bad.success).toBe(false)
    expect(!bad.success && bad.error).toMatch(/plan/)
    expect(state.subscription).toBeNull()
  })
})

describe('removing access', () => {
  it('drops a manual grant to free', async () => {
    await grantOrganizationAccess({ organizationId: 'org_1', plan: 'large', duration: 'forever' })
    const result = await revokeOrganizationAccess({ organizationId: 'org_1' })
    expect(result.success).toBe(true)
    expect(grantedPlan()).toBe('free')
    expect(state.licensePlan).toBe('free')
  })

  it('leaves a Stripe-billed workshop alone', async () => {
    state.subscription = {
      id: 'sub_1',
      planId: 'plan_large',
      status: 'active',
      currentPeriodEnd: new Date(Date.now() + 86_400_000),
      stripeSubscriptionId: 'sub_stripe',
    }
    const result = await revokeOrganizationAccess({ organizationId: 'org_1' })
    expect(result.success).toBe(false)
    expect(!result.success && result.error).toMatch(/Stripe/)
    expect(state.subscription?.status).toBe('active')
  })
})
