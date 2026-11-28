import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  validateHandoffToken,
  submitHandoffUpload,
} from '@/features/handoff/Actions/handoffActions'

vi.mock('@/lib/db', () => ({
  db: {
    serviceRecord: {
      findFirst: vi.fn(),
    },
    inspectionReminderSend: {
      findFirst: vi.fn(),
    },
  },
}))

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn(async (orgId, fn) => {
    const mockTx = {
      serviceRecord: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'sr-123',
          organizationId: 'org-abc',
          title: 'Brake Pad Replacement',
          vehicle: {
            make: 'Toyota',
            model: 'Hilux',
            licensePlate: 'ABC123AU',
          },
        }),
      },
      serviceAttachment: {
        create: vi.fn().mockResolvedValue({ id: 'att-1' }),
      },
      storedImage: {
        create: vi.fn().mockResolvedValue({ id: 'img-1' }),
      },
    }
    return fn(mockTx)
  }),
  withCustomerSessionToken: vi.fn(async (token, fn) => {
    if (token === 'invalid-token' || token === 'expired-tok') {
      const mockTx = {
        customerSession: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      }
      return fn(mockTx)
    }

    const mockTx = {
      customerSession: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'session-123',
          token,
          customerId: 'cust-123',
          organizationId: 'org-abc',
          expiresAt: new Date(Date.now() + 86400000),
          customer: { id: 'cust-123', name: 'John Doe' },
        }),
      },
    }
    return fn(mockTx)
  }),
}))

vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn().mockResolvedValue(true),
}))

describe('Mobile Photo Handoff Actions (S2)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('validateHandoffToken', () => {
    it('resolves valid context for a service record public token', async () => {
      const { db } = await import('@/lib/db')
      vi.mocked(db.serviceRecord.findFirst).mockResolvedValueOnce({
        id: 'sr-123',
        organizationId: 'org-abc',
        title: 'Brake Pad Replacement',
        vehicle: {
          make: 'Toyota',
          model: 'Hilux',
          licensePlate: 'ABC123AU',
        },
        organization: { id: 'org-abc', name: 'Apex Workshop' },
      } as never)

      const result = await validateHandoffToken('valid-token-123')

      expect(result.valid).toBe(true)
      expect(result.organizationId).toBe('org-abc')
      expect(result.entityType).toBe('serviceRecord')
      expect(result.entityId).toBe('sr-123')
      expect(result.vehicleName).toBe('Toyota Hilux')
      expect(result.rego).toBe('ABC123AU')
    })

    it('returns valid: false for an unknown or expired token', async () => {
      const { db } = await import('@/lib/db')
      vi.mocked(db.serviceRecord.findFirst).mockResolvedValueOnce(null)
      vi.mocked(db.inspectionReminderSend.findFirst).mockResolvedValueOnce(null)

      const result = await validateHandoffToken('invalid-token')

      expect(result.valid).toBe(false)
      expect(result.organizationId).toBeUndefined()
    })
  })

  describe('submitHandoffUpload', () => {
    it('rejects upload when session token is invalid', async () => {
      const { db } = await import('@/lib/db')
      vi.mocked(db.serviceRecord.findFirst).mockResolvedValueOnce(null)
      vi.mocked(db.inspectionReminderSend.findFirst).mockResolvedValueOnce(null)

      await expect(
        submitHandoffUpload('expired-tok', 'https://s3.amazonaws.com/img.jpg')
      ).rejects.toThrow('Invalid or expired mobile handoff session.')
    })

    it('creates an attachment and records an audit log on valid upload', async () => {
      const { db } = await import('@/lib/db')
      const { logAudit } = await import('@/lib/audit')

      vi.mocked(db.serviceRecord.findFirst).mockResolvedValueOnce({
        id: 'sr-123',
        organizationId: 'org-abc',
        title: 'Brake Inspection',
        vehicle: null,
        organization: { id: 'org-abc', name: 'Apex' },
      } as never)

      const result = await submitHandoffUpload(
        'valid-token-123',
        'https://s3.amazonaws.com/photo.jpg',
        'Brake rotor wear'
      )

      expect(result.success).toBe(true)
      expect(logAudit).toHaveBeenCalledWith(
        { userId: 'system', organizationId: 'org-abc' },
        expect.objectContaining({
          action: 'handoff.upload',
        })
      )
    })
  })
})
