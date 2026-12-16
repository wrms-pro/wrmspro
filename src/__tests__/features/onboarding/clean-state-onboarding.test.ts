import { describe, expect, it, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  orgMemberFindFirst: vi.fn(),
  orgCreate: vi.fn(),
  orgMemberCreate: vi.fn(),
  planUpsert: vi.fn(),
  subscriptionUpsert: vi.fn(),
  appSettingUpsert: vi.fn(),
  appSettingCreate: vi.fn(),
  seedSampleData: vi.fn(),
  installTemplates: vi.fn(),
  installPresets: vi.fn(),
  setActiveOrgCookie: vi.fn(),
  stripeRetrieve: vi.fn(),
  stripeSubUpdate: vi.fn(),
  stripeSubRetrieve: vi.fn(),
}))

vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
}))
vi.mock('next-intl/server', () => ({
  getLocale: async () => 'en',
  getTranslations: async () => (k: string) => k,
}))
vi.mock('@/lib/auth', () => ({
  auth: {
    api: { getSession: mocks.getSession },
  },
}))
vi.mock('@/lib/db', () => ({
  db: {
    organizationMember: { findFirst: mocks.orgMemberFindFirst },
    subscriptionPlan: { upsert: mocks.planUpsert },
    $transaction: async <T>(
      fn: (tx: {
        organization: { create: typeof mocks.orgCreate }
        organizationMember: { create: typeof mocks.orgMemberCreate }
        appSetting: { create: typeof mocks.appSettingCreate }
      }) => Promise<T>
    ) =>
      fn({
        organization: { create: mocks.orgCreate },
        organizationMember: { create: mocks.orgMemberCreate },
        appSetting: { create: mocks.appSettingCreate },
      }),
  },
}))
vi.mock('@/lib/tenant-db', () => ({
  withTenant: async <T>(
    _orgId: string,
    fn: (tx: {
      subscription: { upsert: typeof mocks.subscriptionUpsert }
      appSetting: { upsert: typeof mocks.appSettingUpsert; create: typeof mocks.appSettingCreate }
    }) => Promise<T>
  ) =>
    fn({
      subscription: { upsert: mocks.subscriptionUpsert },
      appSetting: { upsert: mocks.appSettingUpsert, create: mocks.appSettingCreate },
    }),
}))
vi.mock('@/lib/active-org-cookie', () => ({
  setActiveOrgCookie: mocks.setActiveOrgCookie,
}))
vi.mock('@/lib/audit', () => ({
  logAudit: async () => undefined,
}))
vi.mock('@/features/onboarding/Lib/onboardingDefaults', () => ({
  installDefaultInspectionTemplates: mocks.installTemplates,
  installDefaultLaborPresets: mocks.installPresets,
}))
vi.mock('@/features/onboarding/Lib/sampleData', () => ({
  seedSampleData: mocks.seedSampleData,
}))
vi.mock('@/lib/stripe-config', () => ({
  getStripeClient: async () => ({
    checkout: { sessions: { retrieve: mocks.stripeRetrieve } },
    subscriptions: {
      update: mocks.stripeSubUpdate,
      retrieve: mocks.stripeSubRetrieve,
    },
  }),
  getStripeConfig: async () => ({}),
}))
vi.mock('@/lib/subscription-plans', () => ({
  planRecordFor: async () => ({ id: 'plan-starter' }),
  summariseStripeSubscription: () => ({
    plan: 'starter',
    interval: 'month',
    extraUsers: 0,
    currentPeriodStart: new Date('2026-12-01'),
    currentPeriodEnd: new Date('2026-12-15'),
  }),
}))

import { provisionOnboarding } from '@/features/onboarding/Actions/provisionOnboarding'
import { finalizeOnboarding } from '@/features/onboarding/Actions/finalizeOnboarding'
import { ensureDemoUser } from '@/lib/ensure-demo-user'

describe('clean-state customer onboarding & demo isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getSession.mockResolvedValue({
      user: { id: 'user-clean-1', email: 'owner@workshop.com.au', name: 'Alex Owner' },
    })
    mocks.orgMemberFindFirst.mockResolvedValue(null)
    mocks.orgCreate.mockResolvedValue({ id: 'org-clean-1', name: 'Clean Garage Pty Ltd' })
    mocks.planUpsert.mockResolvedValue({ id: 'plan-starter' })
    mocks.installTemplates.mockResolvedValue({ id: 'tpl-1' })
  })

  it('provisions an empty workshop in provisionOnboarding even when loadSampleData=true is passed', async () => {
    const res = await provisionOnboarding(
      'Clean Garage Pty Ltd',
      true,
      'starter',
      'Australia/Sydney'
    )
    expect(res.success).toBe(true)
    expect(res.data?.organizationId).toBe('org-clean-1')
    expect(mocks.seedSampleData).not.toHaveBeenCalled()
    expect(mocks.subscriptionUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: 'org-clean-1' },
      })
    )
  })

  it('provisions an empty workshop in finalizeOnboarding without seeding sample data', async () => {
    mocks.stripeRetrieve.mockResolvedValue({
      metadata: {
        type: 'onboarding_subscription',
        userId: 'user-clean-1',
        workshopName: 'Clean Garage Pty Ltd',
        loadSampleData: 'true',
        timezone: 'Australia/Sydney',
        plan: 'starter',
      },
      status: 'complete',
      subscription: 'sub_test_clean',
    })
    mocks.stripeSubRetrieve.mockResolvedValue({
      id: 'sub_test_clean',
      status: 'trialing',
      customer: 'cus_test_1',
    })

    const res = await finalizeOnboarding('cs_test_123')
    expect(res.success).toBe(true)
    expect(res.data?.organizationId).toBe('org-clean-1')
    expect(mocks.seedSampleData).not.toHaveBeenCalled()
  })

  it('refuses auto-creating the demo account outside DEMO_MODE=true', async () => {
    await expect(ensureDemoUser()).rejects.toThrow(/disabled unless DEMO_MODE=true/i)
  })

  it('shows "Add your first customer" in onboarding checklist and exposes seed:dev only for dev', () => {
    const onboardingEn = JSON.parse(
      readFileSync(join(process.cwd(), 'messages/en/onboarding.json'), 'utf8')
    ) as { checklist: { steps: { customer: { title: string } } } }
    expect(onboardingEn.checklist.steps.customer.title).toBe('Add your first customer')

    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
      scripts: Record<string, string>
    }
    expect(pkg.scripts['seed:dev']).toContain('prisma/seed_dummy_data.ts')
  })
})
