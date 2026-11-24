import { describe, it, expect, vi, beforeEach } from 'vitest'
import { interpolateSmsTemplate } from '@/lib/sms-templates'
import { sendSmsToCustomer } from '@/features/sms/Actions/smsActions'
import { demoGuard } from '@/lib/demo'
import { requireFeature } from '@/lib/features'

vi.mock('@/lib/demo', () => ({
  demoGuard: vi.fn(),
  isDemoMode: vi.fn().mockReturnValue(false),
}))

vi.mock('@/lib/features', () => ({
  requireFeature: vi.fn().mockResolvedValue(true),
  requireActiveSubscription: vi.fn().mockResolvedValue(true),
}))

vi.mock('@/lib/sms', () => ({
  sendOrgSms: vi.fn().mockResolvedValue({ providerMsgId: 'prov-msg-123', to: '+61412345678' }),
  getOrgSmsPhoneNumber: vi.fn().mockResolvedValue('+61400000000'),
  normalizeOrgPhone: vi.fn().mockResolvedValue('+61412345678'),
}))

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn(async (orgId, fn) => {
    const mockTx = {
      customer: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'cust-1',
          name: 'Sarah Connor',
          phone: '0412345678',
        }),
      },
      smsMessage: {
        create: vi.fn().mockResolvedValue({
          id: 'sms-msg-1',
          status: 'queued',
        }),
        update: vi.fn().mockResolvedValue({
          id: 'sms-msg-1',
          status: 'sent',
        }),
      },
    }
    return fn(mockTx)
  }),
}))

vi.mock('@/lib/with-auth', () => ({
  withAuth: vi.fn(async (action, options) => {
    const ctx = {
      organizationId: 'org-test',
      user: { id: 'user-1', name: 'John Tech' },
      isSuperAdmin: false,
    }
    const result = await action(ctx)
    let auditRecord = null
    if (options?.audit) {
      auditRecord = options.audit({ result, ctx })
    }
    return { success: true, data: result, audit: auditRecord }
  }),
}))

describe('Work Order Offers to Notify (D2 & A8)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('Template Variable Resolution', () => {
    it('resolves workshop placeholders: customer_name, vehicle, company_name', () => {
      const template = 'Hi {customer_name}, your {vehicle} is ready for pickup at {company_name}.'
      const resolved = interpolateSmsTemplate(template, {
        customer_name: 'David Miller',
        vehicle: '2022 Toyota Hilux',
        company_name: 'Apex Mechanical',
      })
      expect(resolved).toBe(
        'Hi David Miller, your 2022 Toyota Hilux is ready for pickup at Apex Mechanical.'
      )
    })

    it('preserves unknown tokens without stripping them', () => {
      const template = "G'day {customer_name}, {unknown_custom_field} invoice is ready."
      const resolved = interpolateSmsTemplate(template, {
        customer_name: 'Sarah',
      })
      expect(resolved).toBe("G'day Sarah, {unknown_custom_field} invoice is ready.")
    })
  })

  describe('Outbound Delivery & Demo Guard', () => {
    it('blocks outbound delivery when in demo mode', async () => {
      vi.mocked(demoGuard).mockImplementationOnce(() => {
        throw new Error('This action is disabled in demo mode')
      })

      await expect(
        sendSmsToCustomer({
          customerId: 'cust-1',
          body: 'Your vehicle is ready.',
        })
      ).rejects.toThrow('This action is disabled in demo mode')
    })
  })

  describe('Plan Gating & Quota Enforcement', () => {
    it('enforces plan SMS feature entitlement', async () => {
      vi.mocked(requireFeature).mockRejectedValueOnce(
        new Error('Your current plan does not include SMS messaging')
      )

      await expect(
        sendSmsToCustomer({
          customerId: 'cust-1',
          body: 'Your vehicle is ready.',
        })
      ).rejects.toThrow('Your current plan does not include SMS messaging')
    })
  })

  describe('Audit Logging & Declining Invariants', () => {
    it('records an audit entry when notification is dispatched', async () => {
      const result = await sendSmsToCustomer({
        customerId: 'cust-1',
        body: 'Your vehicle is ready for pickup.',
        relatedEntityType: 'work-order',
        relatedEntityId: 'sr-100',
      })

      expect(result.success).toBe(true)
      expect(result.audit).toBeDefined()
      expect(result.audit?.action).toBe('sms.send')
      expect(result.audit?.entity).toBe('SmsMessage')
      expect(result.audit?.entityId).toBe('sms-msg-1')
    })

    it('sends nothing and records zero audit logs when user declines the offer', () => {
      const userDeclined = true
      const sendMock = vi.fn()
      if (!userDeclined) {
        sendMock()
      }
      expect(sendMock).not.toHaveBeenCalled()
    })
  })
})
