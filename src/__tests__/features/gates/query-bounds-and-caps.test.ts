import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createWorkOrderStatus } from '@/features/work-order-statuses/Actions/workOrderStatusActions'
import { createMarkType } from '@/features/condition-map/Actions/markTypeActions'
import { saveBackupDestination } from '@/features/settings/data/Actions/backupActions'
import { listEquipment } from '@/features/equipment/Actions/equipmentActions'
import { listDocumentDesigns } from '@/features/invoice-designer/Actions/documentDesignActions'

let mockTx: Record<string, any> = {}

vi.mock('next-intl/server', () => ({
  getLocale: vi.fn().mockResolvedValue('en'),
}))

vi.mock('@/features/condition-map/Lib/loadMarks.server', () => ({
  markTypeCatalogue: vi.fn().mockResolvedValue([
    { id: 'm1', sortOrder: 1 },
  ]),
}))

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn(async (orgId, fn) => fn(mockTx)),
}))

vi.mock('@/lib/with-auth', () => ({
  withAuth: vi.fn(async (action) => {
    const ctx = {
      organizationId: 'org-test-caps',
      userId: 'user-1',
      isSuperAdmin: false,
    }
    return action(ctx)
  }),
}))

describe('Gate Caps and Query Bounds Enforcement (D6 & A5)', () => {
  beforeEach(() => {
    mockTx = {}
    vi.clearAllMocks()
  })

  describe('Work Order Statuses: Max 12 Per Stage', () => {
    it('rejects the 13th status in a stage', async () => {
      mockTx.workOrderStatus = {
        count: vi.fn().mockResolvedValue(12),
        create: vi.fn(),
      }

      await expect(
        createWorkOrderStatus({
          name: '13th Status',
          stage: 'in-progress',
          color: 'neutral',
        })
      ).rejects.toThrow(/maximum number of allowed statuses \(12\)/)
    })
  })

  describe('Condition Mark Types: Max 40 Types', () => {
    it('rejects the 41st mark type for a workshop', async () => {
      mockTx.conditionMarkType = {
        count: vi.fn().mockResolvedValue(40),
        create: vi.fn(),
      }

      await expect(
        createMarkType({
          name: '41st Mark',
          shape: 'circle',
          color: '#FF0000',
        })
      ).rejects.toThrow(/as many kinds of mark as it can take/)
    })
  })

  describe('Backup Destinations: Max 5 Remote Targets', () => {
    it('rejects the 6th backup destination', async () => {
      mockTx.backupDestination = {
        count: vi.fn().mockResolvedValue(5),
        create: vi.fn(),
      }

      await expect(
        saveBackupDestination({
          name: '6th Destination S3',
          provider: 's3',
          bucket: 'overflow-bucket',
          region: 'ap-southeast-2',
          accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
          secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
        })
      ).rejects.toThrow(/at most 5 backup destinations/)
    })
  })

  describe('Pagination: Equipment and Document Designs', () => {
    it('applies take and skip bounds to equipment listing', async () => {
      const findManyMock = vi.fn().mockResolvedValue([])
      mockTx.equipment = {
        findMany: findManyMock,
      }

      await listEquipment({ take: 25, skip: 50 })

      expect(findManyMock).toHaveBeenCalledTimes(1)
      const call = findManyMock.mock.calls[0][0]
      expect(call.take).toBe(25)
      expect(call.skip).toBe(50)
    })

    it('applies take and skip bounds to document design listing', async () => {
      const findManyMock = vi.fn().mockResolvedValue([])
      mockTx.documentDesign = {
        findMany: findManyMock,
      }

      await listDocumentDesigns('invoice', { take: 10, skip: 20 })

      expect(findManyMock).toHaveBeenCalledTimes(1)
      const call = findManyMock.mock.calls[0][0]
      expect(call.take).toBe(10)
      expect(call.skip).toBe(20)
    })
  })
})
