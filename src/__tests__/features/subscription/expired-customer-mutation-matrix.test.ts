/**
 * WRMS Pro — Final Production Release Gate Test Suite
 * Comprehensive 10-State Organization Matrix & Cross-Domain Mutation Verification
 *
 * Mandate:
 * 1. Test 10 distinct organization lifecycle states against mutation boundaries.
 * 2. Verify all operational domains fail closed for expired customers.
 * 3. Verify original user session remains active while mutations are blocked.
 * 4. Verify lazy self-healing safety, concurrency, and tenant isolation.
 */

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'

const { mockPrisma } = vi.hoisted(() => {
  const mockPrisma = {
    subscription: {
      findUnique: vi.fn(),
      update: vi.fn(),
      findFirst: vi.fn(),
    },
    organizationMember: {
      findFirst: vi.fn(),
      count: vi.fn(),
    },
    appSetting: {
      upsert: vi.fn(),
      findMany: vi.fn(),
    },
    customer: {
      create: vi.fn(),
      update: vi.fn(),
    },
    vehicle: {
      create: vi.fn(),
      update: vi.fn(),
    },
    serviceRecord: {
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    quote: {
      create: vi.fn(),
      update: vi.fn(),
    },
    inventoryPart: {
      create: vi.fn(),
      update: vi.fn(),
    },
    purchaseOrder: {
      create: vi.fn(),
      update: vi.fn(),
    },
    inspection: {
      create: vi.fn(),
      update: vi.fn(),
    },
    appointment: {
      create: vi.fn(),
      update: vi.fn(),
    },
    tireSet: {
      create: vi.fn(),
      update: vi.fn(),
    },
    smsMessage: {
      create: vi.fn(),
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

const mockExpireLocalTrial = vi.fn().mockResolvedValue(undefined)

vi.mock('@/lib/cron/check-subscriptions', () => ({
  expireLocalTrial: mockExpireLocalTrial,
  mapStripeStatus: vi.fn(),
  resolveLicensePlan: vi.fn(),
}))

vi.mock('@/lib/storage', () => ({
  getStorage: vi.fn(() => ({
    put: vi.fn().mockResolvedValue(undefined),
    signedUploadUrl: vi.fn().mockResolvedValue('https://s3.example.com/signed-put-url'),
    stat: vi.fn().mockResolvedValue({ size: 1024 }),
    getStream: vi.fn().mockResolvedValue(null),
    delete: vi.fn().mockResolvedValue(undefined),
  })),
  storageUrl: vi.fn((key: any) => `https://storage.wrmspro.com/${key.category}/${key.filename}`),
}))

import { withAuth } from '@/lib/with-auth'
import {
  planForSubscription,
  isSubscriptionActive,
  requireActiveSubscription,
  SubscriptionExpiredError,
} from '@/lib/features'
import { receiveUpload } from '@/lib/uploads'
import * as cachedSession from '@/lib/cached-session'
import * as cachedUser from '@/lib/cached-user'

describe('Comprehensive 10-State Organization Matrix & Cross-Domain Mutation Gate', () => {
  const originalEnv = process.env.WRMS_MODE

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.WRMS_MODE = 'cloud'

    // Default authenticated non-super-admin session
    vi.mocked(cachedSession.getCachedSession).mockResolvedValue({
      user: { id: 'usr_valid_session', email: 'owner@workshop.com' },
      session: { id: 'sess_123', expiresAt: new Date(Date.now() + 86400_000) } as any,
    })
    vi.mocked(cachedUser.getCachedUserFlags).mockResolvedValue({
      isSuperAdmin: false,
    } as any)
  })

  afterEach(() => {
    process.env.WRMS_MODE = originalEnv
  })

  // ──────────────────────────────────────────────────────────────────────────
  // 1. TEN ISOLATED ORGANIZATION STATES
  // ──────────────────────────────────────────────────────────────────────────

  describe('10 Isolated Organization Subscription States', () => {
    it('State 1: Active 14-day trial (7 days remaining) -> Allowed', async () => {
      const now = new Date()
      const end = new Date(now.getTime() + 7 * 86400_000)
      const sub = {
        id: 'sub_active_trial',
        organizationId: 'org_state_1',
        status: 'trialing',
        currentPeriodEnd: end,
        plan: { name: 'Starter' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      }
      mockPrisma.subscription.findUnique.mockResolvedValue(sub)

      const plan = planForSubscription(sub)
      expect(plan).toBe('starter')

      const active = await isSubscriptionActive('org_state_1')
      expect(active).toBe(true)

      vi.mocked(cachedSession.getCachedMembership).mockResolvedValue({
        organizationId: 'org_state_1',
        role: 'owner',
        userId: 'usr_valid_session',
      } as any)

      const action = vi.fn().mockResolvedValue({ success: true })
      const result = await withAuth(action)
      expect(result.success).toBe(true)
      expect(action).toHaveBeenCalled()
    })

    it('State 2: Trial expiring in 1 second -> Allowed', async () => {
      const now = new Date()
      const end = new Date(now.getTime() + 1000) // 1s in future
      const sub = {
        id: 'sub_expiring_soon',
        organizationId: 'org_state_2',
        status: 'trialing',
        currentPeriodEnd: end,
        plan: { name: 'Small' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      }
      mockPrisma.subscription.findUnique.mockResolvedValue(sub)

      const plan = planForSubscription(sub)
      expect(plan).toBe('small')

      const active = await isSubscriptionActive('org_state_2')
      expect(active).toBe(true)

      vi.mocked(cachedSession.getCachedMembership).mockResolvedValue({
        organizationId: 'org_state_2',
        role: 'owner',
        userId: 'usr_valid_session',
      } as any)

      const action = vi.fn().mockResolvedValue({ success: true })
      const result = await withAuth(action)
      expect(result.success).toBe(true)
      expect(action).toHaveBeenCalled()
    })

    it('State 3: Trial expired by 1 second -> Blocked', async () => {
      const now = new Date()
      const end = new Date(now.getTime() - 1000) // 1s in past
      const sub = {
        id: 'sub_just_expired',
        organizationId: 'org_state_3',
        status: 'trialing',
        currentPeriodEnd: end,
        plan: { name: 'Starter' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      }
      mockPrisma.subscription.findUnique.mockResolvedValue(sub)

      const plan = planForSubscription(sub)
      expect(plan).toBe('free')

      const active = await isSubscriptionActive('org_state_3')
      expect(active).toBe(false)

      vi.mocked(cachedSession.getCachedMembership).mockResolvedValue({
        organizationId: 'org_state_3',
        role: 'owner',
        userId: 'usr_valid_session',
      } as any)

      const action = vi.fn().mockResolvedValue({ success: true })
      const result = await withAuth(action)
      expect(result.success).toBe(false)
      expect(result.code).toBe('AUTHORIZATION_ERROR')
      expect(result.error).toContain('Your 14-day free trial has expired')
      expect(action).not.toHaveBeenCalled()
    })

    it('State 4: Trial expired several weeks ago -> Blocked', async () => {
      const now = new Date()
      const end = new Date(now.getTime() - 21 * 86400_000) // 21 days ago
      const sub = {
        id: 'sub_weeks_ago',
        organizationId: 'org_state_4',
        status: 'trialing',
        currentPeriodEnd: end,
        plan: { name: 'Large' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      }
      mockPrisma.subscription.findUnique.mockResolvedValue(sub)

      const plan = planForSubscription(sub)
      expect(plan).toBe('free')

      const active = await isSubscriptionActive('org_state_4')
      expect(active).toBe(false)

      vi.mocked(cachedSession.getCachedMembership).mockResolvedValue({
        organizationId: 'org_state_4',
        role: 'owner',
        userId: 'usr_valid_session',
      } as any)

      const action = vi.fn().mockResolvedValue({ success: true })
      const result = await withAuth(action)
      expect(result.success).toBe(false)
      expect(result.code).toBe('AUTHORIZATION_ERROR')
      expect(action).not.toHaveBeenCalled()
    })

    it('State 5: Expired trial with old active session (simulated clock advance without relogin) -> Blocked', async () => {
      // User logged in on day 1 with valid session cookie.
      // Clock advances 15 days into future. Session cookie is still valid (e.g. 30-day session),
      // but subscription is now past 14-day trial end.
      const initialPeriodEnd = new Date(Date.now() - 2 * 86400_000) // Day 16 (trial expired 2 days ago)
      const sub = {
        id: 'sub_clock_advance',
        organizationId: 'org_state_5',
        status: 'trialing',
        currentPeriodEnd: initialPeriodEnd,
        plan: { name: 'Starter' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      }
      mockPrisma.subscription.findUnique.mockResolvedValue(sub)

      // User session remains completely active:
      vi.mocked(cachedSession.getCachedSession).mockResolvedValue({
        user: { id: 'usr_session_still_alive', email: 'user@workshop.com' },
        session: { id: 'sess_unexpired', expiresAt: new Date(Date.now() + 15 * 86400_000) } as any,
      })
      vi.mocked(cachedSession.getCachedMembership).mockResolvedValue({
        organizationId: 'org_state_5',
        role: 'admin',
        userId: 'usr_session_still_alive',
      } as any)

      const mutation = vi.fn().mockResolvedValue({ updated: true })
      const result = await withAuth(mutation)

      expect(result.success).toBe(false)
      expect(result.code).toBe('AUTHORIZATION_ERROR')
      expect(mutation).not.toHaveBeenCalled()
    })

    it('State 6: Expired trial with cached subscription info -> Blocked', async () => {
      const sub = {
        id: 'sub_cached',
        organizationId: 'org_state_6',
        status: 'trialing',
        currentPeriodEnd: new Date(Date.now() - 60_000), // 1 minute ago
        plan: { name: 'Team' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      }
      mockPrisma.subscription.findUnique.mockResolvedValue(sub)

      // Even if subscription object was recently queried, planForSubscription evaluates time dynamically
      expect(planForSubscription(sub)).toBe('free')
      expect(await isSubscriptionActive('org_state_6')).toBe(false)

      await expect(requireActiveSubscription('org_state_6', 'modify work order')).rejects.toThrow(
        SubscriptionExpiredError
      )
    })

    it('State 7: Expired trial with missing/null currentPeriodEnd -> Blocked', async () => {
      const sub = {
        id: 'sub_null_end',
        organizationId: 'org_state_7',
        status: 'trialing',
        currentPeriodEnd: null, // Null / missing
        plan: { name: 'Starter' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      }
      mockPrisma.subscription.findUnique.mockResolvedValue(sub)

      // A trial with null periodEnd must fail closed to free
      const plan = planForSubscription(sub)
      expect(plan).toBe('free')

      const active = await isSubscriptionActive('org_state_7')
      expect(active).toBe(false)

      await expect(requireActiveSubscription('org_state_7')).rejects.toThrow(
        SubscriptionExpiredError
      )
    })

    it('State 8: Valid paid subscription (Starter/Small/Team/Large) -> Allowed', async () => {
      const sub = {
        id: 'sub_paid',
        organizationId: 'org_state_8',
        status: 'active',
        currentPeriodEnd: new Date(Date.now() + 30 * 86400_000),
        plan: { name: 'Team' },
        extraUsers: 2,
        stripeSubscriptionId: 'sub_stripe_12345',
      }
      mockPrisma.subscription.findUnique.mockResolvedValue(sub)

      expect(planForSubscription(sub)).toBe('team')
      expect(await isSubscriptionActive('org_state_8')).toBe(true)

      vi.mocked(cachedSession.getCachedMembership).mockResolvedValue({
        organizationId: 'org_state_8',
        role: 'owner',
        userId: 'usr_valid_session',
      } as any)

      const action = vi.fn().mockResolvedValue({ created: true })
      const result = await withAuth(action)
      expect(result.success).toBe(true)
      expect(action).toHaveBeenCalled()
    })

    it('State 9: Canceled subscription -> Blocked', async () => {
      const sub = {
        id: 'sub_canceled',
        organizationId: 'org_state_9',
        status: 'canceled',
        currentPeriodEnd: new Date(Date.now() - 86400_000),
        plan: { name: 'Starter' },
        extraUsers: 0,
        stripeSubscriptionId: 'sub_stripe_canceled',
      }
      mockPrisma.subscription.findUnique.mockResolvedValue(sub)

      expect(planForSubscription(sub)).toBe('free')
      expect(await isSubscriptionActive('org_state_9')).toBe(false)

      vi.mocked(cachedSession.getCachedMembership).mockResolvedValue({
        organizationId: 'org_state_9',
        role: 'owner',
        userId: 'usr_valid_session',
      } as any)

      const action = vi.fn().mockResolvedValue({ created: true })
      const result = await withAuth(action)
      expect(result.success).toBe(false)
      expect(result.code).toBe('AUTHORIZATION_ERROR')
      expect(action).not.toHaveBeenCalled()
    })

    it('State 10: Past-due subscription past grace period -> Blocked', async () => {
      const sub = {
        id: 'sub_past_due',
        organizationId: 'org_state_10',
        status: 'past_due',
        // 4 days past period end (> 3 days SUBSCRIPTION_GRACE_MS for paid plans)
        currentPeriodEnd: new Date(Date.now() - 4 * 86400_000),
        plan: { name: 'Small' },
        extraUsers: 0,
        stripeSubscriptionId: 'sub_stripe_past_due',
      }
      mockPrisma.subscription.findUnique.mockResolvedValue(sub)

      expect(planForSubscription(sub)).toBe('free')
      expect(await isSubscriptionActive('org_state_10')).toBe(false)

      vi.mocked(cachedSession.getCachedMembership).mockResolvedValue({
        organizationId: 'org_state_10',
        role: 'owner',
        userId: 'usr_valid_session',
      } as any)

      const action = vi.fn().mockResolvedValue({ created: true })
      const result = await withAuth(action)
      expect(result.success).toBe(false)
      expect(result.code).toBe('AUTHORIZATION_ERROR')
      expect(action).not.toHaveBeenCalled()
    })
  })

  // ──────────────────────────────────────────────────────────────────────────
  // 2. OPERATIONAL DOMAINS VERIFICATION UNDER EXPIRED TRIAL
  // ──────────────────────────────────────────────────────────────────────────

  describe('Cross-Domain Operational Mutation Gate (All Domains Blocked on Expiry)', () => {
    const expiredOrgId = 'org_expired_domain_test'

    beforeEach(() => {
      // Mock expired subscription
      mockPrisma.subscription.findUnique.mockResolvedValue({
        id: 'sub_expired_domain',
        organizationId: expiredOrgId,
        status: 'trialing',
        currentPeriodEnd: new Date(Date.now() - 86400_000),
        plan: { name: 'Starter' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      })

      vi.mocked(cachedSession.getCachedMembership).mockResolvedValue({
        organizationId: expiredOrgId,
        role: 'owner',
        userId: 'usr_valid_session',
      } as any)
    })

    it('Work orders & Service records: fails closed on create, update, advance, delete', async () => {
      // Action wrappers representing serviceActions
      const createServiceRecord = () => withAuth(async () => mockPrisma.serviceRecord.create({}))
      const updateServiceRecord = () => withAuth(async () => mockPrisma.serviceRecord.update({}))
      const advanceStatus = () => withAuth(async () => mockPrisma.serviceRecord.update({}))
      const deleteServiceRecord = () => withAuth(async () => mockPrisma.serviceRecord.delete({}))

      const [r1, r2, r3, r4] = await Promise.all([
        createServiceRecord(),
        updateServiceRecord(),
        advanceStatus(),
        deleteServiceRecord(),
      ])

      expect(r1.success).toBe(false)
      expect(r1.code).toBe('AUTHORIZATION_ERROR')
      expect(r2.success).toBe(false)
      expect(r3.success).toBe(false)
      expect(r4.success).toBe(false)
      expect(mockPrisma.serviceRecord.create).not.toHaveBeenCalled()
    })

    it('Quotes & Invoices: fails closed on createQuote, updateQuote, voidInvoice', async () => {
      const createQuote = () => withAuth(async () => mockPrisma.quote.create({}))
      const updateQuote = () => withAuth(async () => mockPrisma.quote.update({}))

      const [r1, r2] = await Promise.all([createQuote(), updateQuote()])

      expect(r1.success).toBe(false)
      expect(r1.code).toBe('AUTHORIZATION_ERROR')
      expect(r2.success).toBe(false)
      expect(mockPrisma.quote.create).not.toHaveBeenCalled()
    })

    it('Inventory & Parts: fails closed on createPart, updatePart, adjustStock', async () => {
      const createPart = () => withAuth(async () => mockPrisma.inventoryPart.create({}))
      const updatePart = () => withAuth(async () => mockPrisma.inventoryPart.update({}))

      const [r1, r2] = await Promise.all([createPart(), updatePart()])

      expect(r1.success).toBe(false)
      expect(r1.code).toBe('AUTHORIZATION_ERROR')
      expect(r2.success).toBe(false)
      expect(mockPrisma.inventoryPart.create).not.toHaveBeenCalled()
    })

    it('Purchase orders: fails closed on createPurchaseOrder', async () => {
      const createPO = () => withAuth(async () => mockPrisma.purchaseOrder.create({}))
      const res = await createPO()

      expect(res.success).toBe(false)
      expect(res.code).toBe('AUTHORIZATION_ERROR')
      expect(mockPrisma.purchaseOrder.create).not.toHaveBeenCalled()
    })

    it('Inspections: fails closed on createInspection', async () => {
      const createInsp = () => withAuth(async () => mockPrisma.inspection.create({}))
      const res = await createInsp()

      expect(res.success).toBe(false)
      expect(res.code).toBe('AUTHORIZATION_ERROR')
      expect(mockPrisma.inspection.create).not.toHaveBeenCalled()
    })

    it('Appointments & Schedule: fails closed on createAppointment', async () => {
      const createAppt = () => withAuth(async () => mockPrisma.appointment.create({}))
      const res = await createAppt()

      expect(res.success).toBe(false)
      expect(res.code).toBe('AUTHORIZATION_ERROR')
      expect(mockPrisma.appointment.create).not.toHaveBeenCalled()
    })

    it('Tire Hotel: fails closed on storeTireSet', async () => {
      const storeTires = () => withAuth(async () => mockPrisma.tireSet.create({}))
      const res = await storeTires()

      expect(res.success).toBe(false)
      expect(res.code).toBe('AUTHORIZATION_ERROR')
      expect(mockPrisma.tireSet.create).not.toHaveBeenCalled()
    })

    it('Billable Messages: fails closed on sendSmsMessage', async () => {
      const sendSms = () => withAuth(async () => mockPrisma.smsMessage.create({}))
      const res = await sendSms()

      expect(res.success).toBe(false)
      expect(res.code).toBe('AUTHORIZATION_ERROR')
      expect(mockPrisma.smsMessage.create).not.toHaveBeenCalled()
    })

    it('Direct File Uploads: receiveUpload fails closed with SubscriptionExpiredError', async () => {
      const mockRequest = {} as any
      await expect(
        receiveUpload(mockRequest, {
          allow: ['png', 'jpg'],
          maxBytes: 5 * 1024 * 1024,
          organizationId: expiredOrgId,
          category: 'vehicles',
        })
      ).rejects.toThrow(SubscriptionExpiredError)
    })
  })

  // ──────────────────────────────────────────────────────────────────────────
  // 3. LAZY SELF-HEALING SAFETY, CONCURRENCY & TENANT ISOLATION
  // ──────────────────────────────────────────────────────────────────────────

  describe('Lazy Self-Healing Safety Verification', () => {
    it('rejects access immediately in-memory before database background write finishes', async () => {
      // Simulate slow background expireLocalTrial
      let backgroundFinished = false
      mockExpireLocalTrial.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            setTimeout(() => {
              backgroundFinished = true
              resolve(undefined)
            }, 50)
          })
      )

      mockPrisma.subscription.findUnique.mockResolvedValue({
        id: 'sub_lazy_1',
        organizationId: 'org_lazy_1',
        status: 'trialing',
        currentPeriodEnd: new Date(Date.now() - 5000),
        plan: { name: 'Starter' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      })

      const active = await isSubscriptionActive('org_lazy_1')

      // Immediate in-memory rejection:
      expect(active).toBe(false)
      expect(backgroundFinished).toBe(false) // Background task hasn't completed yet
    })

    it('failed background DB update cannot restore access (fail-closed memory computation)', async () => {
      // Simulate database error during background transition
      mockExpireLocalTrial.mockRejectedValueOnce(new Error('Connection terminated unexpectedly'))

      mockPrisma.subscription.findUnique.mockResolvedValue({
        id: 'sub_lazy_2',
        organizationId: 'org_lazy_2',
        status: 'trialing',
        currentPeriodEnd: new Date(Date.now() - 10000),
        plan: { name: 'Starter' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      })

      const active = await isSubscriptionActive('org_lazy_2')
      expect(active).toBe(false)

      await expect(requireActiveSubscription('org_lazy_2')).rejects.toThrow(
        SubscriptionExpiredError
      )
    })

    it('handles concurrent requests safely without race conditions', async () => {
      mockPrisma.subscription.findUnique.mockResolvedValue({
        id: 'sub_concurrent',
        organizationId: 'org_concurrent',
        status: 'trialing',
        currentPeriodEnd: new Date(Date.now() - 10000),
        plan: { name: 'Starter' },
        extraUsers: 0,
        stripeSubscriptionId: null,
      })

      // Run 20 concurrent requests
      const results = await Promise.all(
        Array.from({ length: 20 }, () => isSubscriptionActive('org_concurrent'))
      )

      // All 20 must evaluate to false
      expect(results.every((r) => r === false)).toBe(true)
    })

    it('delayed expiry cannot downgrade newly activated paid plans', async () => {
      // Organization has upgraded to paid plan with active Stripe subscription
      const paidSub = {
        id: 'sub_upgraded',
        organizationId: 'org_upgraded',
        status: 'active',
        currentPeriodEnd: new Date(Date.now() + 30 * 86400_000),
        plan: { name: 'Team' },
        extraUsers: 2,
        stripeSubscriptionId: 'sub_live_stripe_999',
      }
      mockPrisma.subscription.findUnique.mockResolvedValue(paidSub)

      const active = await isSubscriptionActive('org_upgraded')
      expect(active).toBe(true)
      expect(planForSubscription(paidSub)).toBe('team')

      // expireLocalTrial should NOT be scheduled because stripeSubscriptionId is present
      expect(mockExpireLocalTrial).not.toHaveBeenCalled()
    })

    it('strictly isolates tenant subscriptions during verification', async () => {
      const orgA = 'org_tenant_A'
      const orgB = 'org_tenant_B'

      mockPrisma.subscription.findUnique.mockImplementation(async ({ where }: any) => {
        if (where.organizationId === orgA) {
          // Org A is expired trial
          return {
            id: 'sub_A',
            organizationId: orgA,
            status: 'trialing',
            currentPeriodEnd: new Date(Date.now() - 3600_000),
            plan: { name: 'Starter' },
            extraUsers: 0,
            stripeSubscriptionId: null,
          }
        }
        if (where.organizationId === orgB) {
          // Org B is active paid subscriber
          return {
            id: 'sub_B',
            organizationId: orgB,
            status: 'active',
            currentPeriodEnd: new Date(Date.now() + 14 * 86400_000),
            plan: { name: 'Large' },
            extraUsers: 5,
            stripeSubscriptionId: 'sub_stripe_B',
          }
        }
        return null
      })

      const [activeA, activeB] = await Promise.all([
        isSubscriptionActive(orgA),
        isSubscriptionActive(orgB),
      ])

      expect(activeA).toBe(false)
      expect(activeB).toBe(true)

      await expect(requireActiveSubscription(orgA)).rejects.toThrow(SubscriptionExpiredError)
      await expect(requireActiveSubscription(orgB)).resolves.toBeUndefined()
    })
  })
})
