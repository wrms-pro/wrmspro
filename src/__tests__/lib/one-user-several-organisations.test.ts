/**
 * ADR-014 class 4: the two questions that span several workshops at once.
 *
 * "How many workshops may this user create?" depends on the best plan across
 * every workshop they own. "Which custom cards may this dashboard layout keep?"
 * depends on the user's widgets in every workshop they belong to. Both were one
 * query with `organizationId: { in: [...] }`, and that is the one shape a
 * policy comparing against a single `app.current_organization` cannot express —
 * it matches at most one id in the list, so under row-level security the query
 * returns nothing.
 *
 * Neither failure raises, and that is what makes them worth a test. An empty
 * subscription list reduces to the free plan, so a paying owner is told they
 * may not create another workshop. An empty widget list makes `normalizeLayout`
 * find no custom cards worth keeping, so saving the layout deletes all of them.
 * Both look like a product decision from the outside.
 *
 * `withTenant` is real here. Mocking it would leave these asserting that a stub
 * was called, when the claim is that each organisation is declared in turn.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({
  logger: {
    child: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  },
}))

vi.mock('@/lib/db', () => ({
  db: {
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
    organizationMember: { findMany: vi.fn() },
    subscription: { findUnique: vi.fn() },
    dashboardWidget: { findMany: vi.fn() },
    user: { update: vi.fn() },
  },
}))

import { db } from '@/lib/db'
import { getCachedSession } from '@/lib/cached-session'
import { TENANT_SETTING } from '@/lib/tenant-db'
import { getMaxOrganizations, PLAN_FEATURES } from '@/lib/features'
import { saveDashboardLayout } from '@/features/dashboard/Actions/dashboardLayoutActions'

const ORG_A = 'org-a'
const ORG_B = 'org-b'
const USER = 'user-1'

/** Every organisation declared to Postgres, in order. */
let declared: string[] = []

const activePlan = (name: string) => ({
  status: 'active',
  currentPeriodEnd: new Date('2099-01-01T00:00:00Z'),
  plan: { name },
})

beforeEach(() => {
  vi.resetAllMocks()
  declared = []
  process.env.WRMS_MODE = 'cloud'

  vi.mocked(db.$executeRaw).mockImplementation((async (_s: unknown, ...values: unknown[]) => {
    if (String(values[0]) === TENANT_SETTING) declared.push(String(values[1]))
    return 1
  }) as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
})

afterEach(() => {
  delete process.env.WRMS_MODE
})

describe('getMaxOrganizations', () => {
  it('declares each owned organisation in turn', async () => {
    vi.mocked(db.organizationMember.findMany).mockResolvedValue([
      { organizationId: ORG_A },
      { organizationId: ORG_B },
    ] as never)
    vi.mocked(db.subscription.findUnique).mockResolvedValue(null)

    await getMaxOrganizations(USER)

    expect(declared).toEqual([ORG_A, ORG_B])
  })

  it('takes the best plan across every organisation, not the first', async () => {
    vi.mocked(db.organizationMember.findMany).mockResolvedValue([
      { organizationId: ORG_A },
      { organizationId: ORG_B },
    ] as never)
    vi.mocked(db.subscription.findUnique).mockImplementation((async (args: {
      where: { organizationId: string }
    }) => (args.where.organizationId === ORG_B ? activePlan('Enterprise') : null)) as never)

    const max = await getMaxOrganizations(USER)

    // The paying workshop is second. A loop that stopped early, or one that
    // read only the active organisation, would answer with the free plan.
    expect(max).toBe(PLAN_FEATURES.enterprise.maxOrganizations)
  })

  it('scopes each subscription read to the organisation it declared', async () => {
    vi.mocked(db.organizationMember.findMany).mockResolvedValue([
      { organizationId: ORG_A },
    ] as never)
    vi.mocked(db.subscription.findUnique).mockResolvedValue(null)

    await getMaxOrganizations(USER)

    expect(vi.mocked(db.subscription.findUnique)).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: ORG_A } })
    )
  })

  it('asks nothing when the user owns nothing', async () => {
    vi.mocked(db.organizationMember.findMany).mockResolvedValue([] as never)

    const max = await getMaxOrganizations(USER)

    expect(max).toBe(PLAN_FEATURES.free.maxOrganizations)
    expect(declared).toEqual([])
    expect(vi.mocked(db.subscription.findUnique)).not.toHaveBeenCalled()
  })

  it('reads only owned organisations, not every membership', async () => {
    // Being a mechanic in a workshop on the enterprise plan does not entitle
    // you to create workshops of your own.
    vi.mocked(db.organizationMember.findMany).mockResolvedValue([] as never)

    await getMaxOrganizations(USER)

    expect(vi.mocked(db.organizationMember.findMany)).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: USER, role: 'owner' } })
    )
  })
})

describe('saveDashboardLayout', () => {
  /** The card positions the layout was actually saved with. */
  const savedCards = () => {
    const call = vi.mocked(db.user.update).mock.calls[0]?.[0] as
      | { data: { dashboardLayout: { cards: Record<string, unknown> } } }
      | undefined
    if (!call) throw new Error('the layout was never saved')
    return call.data.dashboardLayout.cards
  }

  beforeEach(() => {
    vi.mocked(getCachedSession).mockResolvedValue({ user: { id: USER } } as never)
    vi.mocked(db.user.update).mockResolvedValue({} as never)
  })

  it('gathers the widgets from every workshop the user belongs to', async () => {
    vi.mocked(db.organizationMember.findMany).mockResolvedValue([
      { organizationId: ORG_A },
      { organizationId: ORG_B },
    ] as never)
    vi.mocked(db.dashboardWidget.findMany).mockImplementation((async (args: {
      where: { organizationId: string }
    }) =>
      args.where.organizationId === ORG_A ? [{ id: 'w-a' }] : [{ id: 'w-b' }]) as never)

    const result = await saveDashboardLayout({
      version: 2,
      cards: { 'custom:w-b': { x: 0, y: 0, w: 2, h: 2 } },
    })

    expect(result.success).toBe(true)
    expect(declared).toEqual([ORG_A, ORG_B])

    // The card lives in the second workshop. Reading only the first would drop
    // it from the saved layout without saying so.
    expect(Object.keys(savedCards())).toContain('custom:w-b')
  })

  it('scopes each widget read to its own organisation and to the user', async () => {
    vi.mocked(db.organizationMember.findMany).mockResolvedValue([
      { organizationId: ORG_A },
    ] as never)
    vi.mocked(db.dashboardWidget.findMany).mockResolvedValue([] as never)

    await saveDashboardLayout([])

    expect(vi.mocked(db.dashboardWidget.findMany)).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: USER, organizationId: ORG_A },
      })
    )
  })

  it('drops a card the user has no widget for', async () => {
    vi.mocked(db.organizationMember.findMany).mockResolvedValue([
      { organizationId: ORG_A },
    ] as never)
    vi.mocked(db.dashboardWidget.findMany).mockResolvedValue([] as never)

    await saveDashboardLayout({
      version: 2,
      cards: { 'custom:someone-elses': { x: 0, y: 0, w: 2, h: 2 } },
    })

    expect(Object.keys(savedCards())).not.toContain('custom:someone-elses')
  })

  it('refuses without a session, before touching the database', async () => {
    vi.mocked(getCachedSession).mockResolvedValue(null as never)

    const result = await saveDashboardLayout([])

    expect(result.success).toBe(false)
    expect(vi.mocked(db.organizationMember.findMany)).not.toHaveBeenCalled()
  })
})
