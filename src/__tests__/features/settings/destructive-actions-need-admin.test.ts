/**
 * Wiping a workshop's data, and cancelling its subscription, are not things an
 * ordinary member may do.
 *
 * Both actions ran under `withAuth` with **no** `requiredPermissions`. An empty
 * required list means `[].every(...)`, which is `true`, so `resolveAuthorization`
 * returns `granted_by_role` for anyone -- including a member holding a custom
 * role with no permissions ticked at all. Omitting `requiredPermissions` reads
 * as "locked down" and means "any member".
 *
 * `deleteContent` cascades through vehicles, customers, quotes, inventory,
 * inspections and every service record and invoice hanging off them. The
 * settings page shows its button to everyone -- only the neighbouring
 * "delete workshop" control is wrapped in `isOwner &&` -- and the page itself
 * has no permission check. So a mechanic could destroy the workshop's business
 * records, and the confirmation dialog was the only thing in the way. A typed
 * confirmation is a speed bump, not authorization.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/demo', () => ({ demoGuard: vi.fn(), isDemoMode: false }))
vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn().mockResolvedValue(undefined),
  logAuditAfterResponse: vi.fn(),
}))
vi.mock('fs/promises', () => ({ default: { unlink: vi.fn() }, unlink: vi.fn() }))
vi.mock('@/lib/resolve-upload-path', () => ({ resolveUploadPath: vi.fn() }))
vi.mock('@/lib/stripe-config', () => ({ getStripeClient: vi.fn() }))
/**
 * A Prisma stand-in that answers for any model.
 *
 * deleteContent touches a dozen of them, and an incomplete mock is worse than
 * no test here: the action throws on the first missing model, withAuth turns
 * that into `success: false`, and a "refuses an ordinary member" assertion
 * passes without authorization having been consulted at all. The first version
 * of this file did exactly that.
 */
vi.mock('@/lib/db', () => {
  const model = () => ({
    findMany: vi.fn().mockResolvedValue([]),
    findFirst: vi.fn().mockResolvedValue(null),
    findUnique: vi.fn().mockResolvedValue(null),
    deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    update: vi.fn().mockResolvedValue({}),
    create: vi.fn().mockResolvedValue({}),
    count: vi.fn().mockResolvedValue(0),
  })
  const models = new Map<string, ReturnType<typeof model>>()
  // Named, so `$transaction` can hand the callback the proxy itself. It used to
  // pass `this` -- the handler object -- which worked only while the code under
  // test reached for `db` directly and ignored the client it was given. Now
  // that deleteContent runs inside withTenant and uses `tx`, passing anything
  // but the proxy hands it a client with no models on it.
  const proxy: unknown = new Proxy(
    {},
    {
      get(_target, property: string) {
        if (property === '$transaction') {
          return vi.fn(async (arg: unknown) =>
            Array.isArray(arg) ? Promise.all(arg) : (arg as (tx: unknown) => unknown)(proxy)
          )
        }
        // withTenant declares the organisation before the work; the stand-in
        // has to accept that statement.
        if (property === '$executeRaw') return vi.fn().mockResolvedValue(1)
        if (!models.has(property)) models.set(property, model())
        return models.get(property)
      },
    }
  )
  return { db: proxy }
})

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { getStripeClient } from '@/lib/stripe-config'
import { deleteContent } from '@/features/settings/Actions/deleteContent'
import { cancelSubscription } from '@/features/subscription/Actions/subscriptionActions'

const ORG = 'org-1'

function signedInAs(membership: { role: string; roleId?: string | null; customRole?: unknown }) {
  vi.mocked(getCachedSession).mockResolvedValue({
    user: { id: 'user-1', email: 'staff@example.com' },
  } as never)
  vi.mocked(getCachedMembership).mockResolvedValue({
    organizationId: ORG,
    roleId: null,
    customRole: null,
    ...membership,
  } as never)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(db.user.findUnique).mockResolvedValue({ isSuperAdmin: false } as never)
  vi.mocked(db.subscription.findUnique).mockResolvedValue({
    stripeSubscriptionId: 'sub_123',
  } as never)
  vi.mocked(getStripeClient).mockResolvedValue({
    subscriptions: { update: vi.fn().mockResolvedValue({}) },
  } as never)
})

describe('deleteContent', () => {
  it('refuses a member with a restricted custom role', async () => {
    // The clearest statement of the hole: this member was given a role with no
    // permissions at all, and could still wipe the workshop.
    signedInAs({
      role: 'member',
      roleId: 'role-1',
      customRole: { isAdmin: false, permissions: [] },
    })

    const result = await deleteContent({ vehicles: true })

    expect(result.success).toBe(false)
    expect(db.vehicle.deleteMany).not.toHaveBeenCalled()
  })

  it('refuses a member with no custom role', async () => {
    signedInAs({ role: 'member', roleId: null, customRole: null })
    const result = await deleteContent({ vehicles: true })
    expect(result.success).toBe(false)
    expect(db.vehicle.deleteMany).not.toHaveBeenCalled()
  })

  it('allows an owner', async () => {
    signedInAs({ role: 'owner' })
    const result = await deleteContent({ vehicles: true })
    expect(result.success).toBe(true)
  })

  it('allows an admin', async () => {
    signedInAs({ role: 'admin' })
    const result = await deleteContent({ vehicles: true })
    expect(result.success).toBe(true)
  })

  it('allows a custom role marked as administrator', async () => {
    signedInAs({
      role: 'member',
      roleId: 'role-1',
      customRole: { isAdmin: true, permissions: [] },
    })
    const result = await deleteContent({ vehicles: true })
    expect(result.success).toBe(true)
  })
})

describe('cancelSubscription', () => {
  it('refuses an ordinary member', async () => {
    signedInAs({
      role: 'member',
      roleId: 'role-1',
      customRole: { isAdmin: false, permissions: [] },
    })
    const result = await cancelSubscription()
    expect(result.success).toBe(false)
    expect(db.subscription.update).not.toHaveBeenCalled()
  })

  it('allows an owner', async () => {
    signedInAs({ role: 'owner' })
    const result = await cancelSubscription()
    expect(result.success).toBe(true)
  })
})
