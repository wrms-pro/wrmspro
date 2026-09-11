/**
 * An organisation is never created without its owner.
 *
 * These were two statements: create the organisation, then create the
 * membership. If the second failed, the first survived as an organisation
 * nobody belongs to -- invisible in the switcher, undeletable through the UI,
 * and still counted against the plan's organisation limit.
 *
 * Retrying did not recover it either. The duplicate-org guard checks whether
 * the user has a *membership*, and the failed attempt created none, so the
 * retry made a second organisation and left the first orphaned for good.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/auth', () => ({
  auth: { api: { getSession: vi.fn() } },
}))
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
  cookies: vi.fn(async () => ({ set: vi.fn() })),
}))
vi.mock('next-intl/server', () => ({
  getLocale: vi.fn(async () => 'en'),
  getTranslations: vi.fn(async () => (key: string) => key),
}))
vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn(async () => undefined),
  logAuditAfterResponse: vi.fn(),
}))
vi.mock('../../../features/onboarding/Lib/onboardingDefaults', () => ({
  installDefaultInspectionTemplates: vi.fn(async () => null),
  installDefaultLaborPresets: vi.fn(async () => undefined),
}))
vi.mock('@/lib/db', () => ({
  db: {
    organizationMember: { findFirst: vi.fn(), create: vi.fn() },
    organization: { create: vi.fn() },
    appSetting: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}))

import { createOnboardingOrg } from '@/features/onboarding/Actions/createOnboardingOrg'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'

const INPUT = { workshopName: 'Test Workshop', loadSampleData: false }

/** A transaction client whose membership insert fails, as a constraint would. */
function failingMembership() {
  return {
    organization: { create: vi.fn(async () => ({ id: 'org-1' })) },
    organizationMember: {
      create: vi.fn(async () => {
        throw new Error('membership insert failed')
      }),
    },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(auth.api.getSession).mockResolvedValue({
    user: { id: 'user-1', email: 'a@b.test' },
  } as never)
  vi.mocked(db.organizationMember.findFirst).mockResolvedValue(null as never)
})

describe('createOnboardingOrg', () => {
  it('creates the organisation and its owner in one transaction', async () => {
    // The action also starts a trial inside the same transaction, which reads
    // and writes subscription rows. Without them `tx.subscription` is
    // undefined and the action fails on a mock gap rather than on anything
    // this test is about -- which is what it was doing.
    const tx = {
      organization: { create: vi.fn(async () => ({ id: 'org-1' })) },
      organizationMember: { create: vi.fn(async () => ({ id: 'mem-1' })) },
      appSetting: { create: vi.fn(async () => ({ id: 'set-1' })) },
      subscription: {
        findUnique: vi.fn(async () => null),
        create: vi.fn(async () => ({ id: 'sub-1' })),
      },
      subscriptionPlan: {
        findFirst: vi.fn(async () => ({ id: 'plan-1' })),
        create: vi.fn(async () => ({ id: 'plan-1' })),
      },
    }
    vi.mocked(db.$transaction).mockImplementation(async (fn: any) => fn(tx))

    const result = await createOnboardingOrg(INPUT)

    expect(result.success).toBe(true)
    expect(tx.organization.create).toHaveBeenCalled()
    expect(tx.organizationMember.create).toHaveBeenCalled()
    expect(
      vi.mocked(db.organization.create),
      'creating the organisation outside the transaction leaves it behind when the owner fails'
    ).not.toHaveBeenCalled()
  })

  it('fails the whole action when the owner cannot be created', async () => {
    vi.mocked(db.$transaction).mockImplementation(async (fn: any) => fn(failingMembership()))

    const result = await createOnboardingOrg(INPUT)

    // Naming the failure, not just its shape: `success: false` alone would be
    // satisfied by any crash on the way in, including the mocks being wrong.
    expect(result).toMatchObject({ success: false, error: 'membership insert failed' })
  })

  it('leaves nothing behind for the retry to trip over', async () => {
    // The organisation insert lives inside the transaction, so a failed
    // membership rolls it back. Nothing reaches the database through the
    // non-transactional client, which is what the assertion below pins.
    vi.mocked(db.$transaction).mockImplementation(async (fn: any) => fn(failingMembership()))

    await createOnboardingOrg(INPUT)

    expect(vi.mocked(db.organization.create)).not.toHaveBeenCalled()
    expect(vi.mocked(db.organizationMember.create)).not.toHaveBeenCalled()
  })

  it('still refuses a user who already belongs to an organisation', async () => {
    vi.mocked(db.organizationMember.findFirst).mockResolvedValue({ id: 'mem-0' } as never)

    const result = await createOnboardingOrg(INPUT)

    expect(result.success).toBe(false)
    expect(vi.mocked(db.$transaction)).not.toHaveBeenCalled()
  })
})
