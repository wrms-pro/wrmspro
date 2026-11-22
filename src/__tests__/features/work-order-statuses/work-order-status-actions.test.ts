import { describe, it, expect, vi, beforeEach } from 'vitest'

const workOrderStatus = {
  findMany: vi.fn(),
  findFirst: vi.fn(),
  count: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
}
const serviceRecord = {
  updateMany: vi.fn(),
}

vi.mock('@/lib/tenant-db', () => ({
  withTenant: async (_orgId: string, fn: (tx: any) => Promise<unknown>) => {
    return fn({ workOrderStatus, serviceRecord })
  },
}))

vi.mock('@/lib/with-auth', () => ({
  withAuth: async (fn: (ctx: { organizationId: string; userId: string }) => Promise<unknown>) => {
    try {
      const data = await fn({ organizationId: 'org-1', userId: 'user-1' })
      return { success: true, data }
    } catch (error) {
      return { success: false, error: (error as Error).message }
    }
  },
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import {
  archiveWorkOrderStatus,
  createWorkOrderStatus,
  listWorkOrderStatuses,
  reorderWorkOrderStatuses,
  updateWorkOrderStatus,
} from '@/features/work-order-statuses/Actions/workOrderStatusActions'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('workOrderStatusActions', () => {
  describe('listWorkOrderStatuses', () => {
    it('returns active statuses for the organization sorted by sortOrder', async () => {
      workOrderStatus.findMany.mockResolvedValue([
        {
          id: 's-1',
          name: 'Ready for pickup',
          stage: 'completed',
          color: 'emerald',
          notifyCustomer: true,
          messageTemplate: 'Hi {customer_name}',
          sortOrder: 0,
        },
      ])

      const result = await listWorkOrderStatuses()

      expect(result.success).toBe(true)
      expect(workOrderStatus.findMany).toHaveBeenCalledWith({
        where: { organizationId: 'org-1', archivedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        select: expect.any(Object),
      })
      expect(result.data).toHaveLength(1)
      expect(result.data[0].name).toBe('Ready for pickup')
    })
  })

  describe('createWorkOrderStatus', () => {
    it('creates status and assigns sortOrder based on count in stage', async () => {
      workOrderStatus.count.mockResolvedValue(2)
      workOrderStatus.create.mockResolvedValue({
        id: 's-new',
        name: 'Waiting for parts',
        stage: 'in-progress',
        color: 'amber',
        notifyCustomer: false,
        messageTemplate: null,
        sortOrder: 2,
      })

      const result = await createWorkOrderStatus({
        name: 'Waiting for parts',
        stage: 'in-progress',
        color: 'amber',
        notifyCustomer: false,
      })

      expect(result.success).toBe(true)
      expect(workOrderStatus.create).toHaveBeenCalledWith({
        data: {
          organizationId: 'org-1',
          name: 'Waiting for parts',
          stage: 'in-progress',
          color: 'amber',
          notifyCustomer: false,
          messageTemplate: null,
          sortOrder: 2,
        },
        select: expect.any(Object),
      })
    })

    it('rejects creation when stage has reached maximum of 12 statuses', async () => {
      workOrderStatus.count.mockResolvedValue(12)

      const result = await createWorkOrderStatus({
        name: 'Thirteenth status',
        stage: 'in-progress',
        color: 'slate',
      })

      expect(result.success).toBe(false)
      expect(result.error).toContain('maximum number of allowed statuses')
      expect(workOrderStatus.create).not.toHaveBeenCalled()
    })
  })

  describe('updateWorkOrderStatus', () => {
    it('updates status and clears customStatusId on jobs if stage changed', async () => {
      workOrderStatus.findFirst.mockResolvedValue({ id: 's-1', stage: 'in-progress' })
      workOrderStatus.update.mockResolvedValue({
        id: 's-1',
        name: 'Done and inspected',
        stage: 'completed',
        color: 'emerald',
        notifyCustomer: true,
        messageTemplate: null,
        sortOrder: 0,
      })

      const result = await updateWorkOrderStatus({
        id: 's-1',
        name: 'Done and inspected',
        stage: 'completed',
        color: 'emerald',
        notifyCustomer: true,
      })

      expect(result.success).toBe(true)
      // Clears jobs at the old stage
      expect(serviceRecord.updateMany).toHaveBeenCalledWith({
        where: { organizationId: 'org-1', customStatusId: 's-1' },
        data: { customStatusId: null, customStatusSince: null },
      })
      expect(workOrderStatus.update).toHaveBeenCalledWith({
        where: { id: 's-1' },
        data: {
          name: 'Done and inspected',
          stage: 'completed',
          color: 'emerald',
          notifyCustomer: true,
          messageTemplate: null,
        },
        select: expect.any(Object),
      })
    })
  })

  describe('archiveWorkOrderStatus', () => {
    it('soft archives the status setting archivedAt timestamp', async () => {
      workOrderStatus.findFirst.mockResolvedValue({ id: 's-1', name: 'Old Status' })
      workOrderStatus.update.mockResolvedValue({})

      const result = await archiveWorkOrderStatus('s-1')

      expect(result.success).toBe(true)
      expect(workOrderStatus.update).toHaveBeenCalledWith({
        where: { id: 's-1' },
        data: { archivedAt: expect.any(Date) },
      })
    })
  })

  describe('reorderWorkOrderStatuses', () => {
    it('updates sortOrder for all ids in the stage', async () => {
      workOrderStatus.findMany.mockResolvedValue([
        { id: 's-1' },
        { id: 's-2' },
        { id: 's-3' },
      ])
      workOrderStatus.update.mockResolvedValue({})

      const result = await reorderWorkOrderStatuses({
        stage: 'in-progress',
        ids: ['s-3', 's-1', 's-2'],
      })

      expect(result.success).toBe(true)
      expect(workOrderStatus.update).toHaveBeenCalledTimes(3)
      expect(workOrderStatus.update).toHaveBeenNthCalledWith(1, {
        where: { id: 's-3' },
        data: { sortOrder: 0 },
      })
      expect(workOrderStatus.update).toHaveBeenNthCalledWith(2, {
        where: { id: 's-1' },
        data: { sortOrder: 1 },
      })
      expect(workOrderStatus.update).toHaveBeenNthCalledWith(3, {
        where: { id: 's-2' },
        data: { sortOrder: 2 },
      })
    })
  })
})
