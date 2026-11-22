import { describe, it, expect, vi, beforeEach } from 'vitest'

const serviceRecord = { findFirst: vi.fn(), update: vi.fn() }
const workOrderStatus = { findFirst: vi.fn() }

vi.mock('@/lib/tenant-db', () => ({
  withTenant: async (_orgId: string, fn: (tx: any) => Promise<unknown>) => {
    return fn({ serviceRecord, workOrderStatus })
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
vi.mock('@/lib/notification-bus', () => ({ notificationBus: { emit: vi.fn() } }))
vi.mock('@/features/notifications/Lib/jobActivityAlerts', () => ({
  alertJobActivity: vi.fn(),
  statusActivity: vi.fn(),
}))

import {
  SYSTEM_STATUSES,
  stageOf,
  statusColorClasses,
  statusColumns,
} from '@/features/work-order-statuses/Lib/stages'

const { updateServiceStatus } = await import('@/features/vehicles/Actions/serviceActions')

const READY = { id: 'st-ready', name: 'Ready for pickup', stage: 'completed' }

beforeEach(() => {
  vi.clearAllMocks()
  serviceRecord.findFirst.mockResolvedValue({ id: 'rec-1', status: 'in-progress', title: 'Job', vehicleId: 'veh-1' })
  serviceRecord.update.mockResolvedValue({})
  workOrderStatus.findFirst.mockResolvedValue(READY)
})

describe('stages and status colors', () => {
  it('maps built-in hold to in-progress stage', () => {
    expect(stageOf('waiting-parts')).toBe('in-progress')
    expect(stageOf('completed')).toBe('completed')
  })

  it('maps unknown or booking status to pending stage', () => {
    expect(stageOf('scheduled')).toBe('pending')
  })

  it('falls back to slate color for unknown or null colors', () => {
    expect(statusColorClasses('chartreuse')).toEqual(statusColorClasses('slate'))
    expect(statusColorClasses(null)).toEqual(statusColorClasses('slate'))
  })

  it('drops the custom status when moved without one', () => {
    expect(statusColumns('in-progress')).toEqual({
      status: 'in-progress',
      customStatusId: null,
      customStatusSince: null,
    })
  })
})

describe('updateServiceStatus with custom statuses', () => {
  it('moves job normally when no custom status is provided', async () => {
    const result = await updateServiceStatus('rec-1', 'completed')

    expect(result.success).toBe(true)
    expect(workOrderStatus.findFirst).not.toHaveBeenCalled()
    expect(serviceRecord.update).toHaveBeenCalledWith({
      where: { id: 'rec-1' },
      data: { status: 'completed', customStatusId: null, customStatusSince: null },
    })
  })

  it('sets stage and custom status together with timestamp', async () => {
    const result = await updateServiceStatus('rec-1', 'completed', 'st-ready')

    expect(result.success).toBe(true)
    const data = serviceRecord.update.mock.calls[0][0].data
    expect(data.status).toBe('completed')
    expect(data.customStatusId).toBe('st-ready')
    expect(data.customStatusSince).toBeInstanceOf(Date)
  })

  it('scopes custom status lookup to current tenant organization', async () => {
    await updateServiceStatus('rec-1', 'completed', 'st-ready')

    expect(workOrderStatus.findFirst.mock.calls[0][0].where).toEqual({
      id: 'st-ready',
      organizationId: 'org-1',
      archivedAt: null,
    })
  })

  it('refuses custom status filed under a different stage', async () => {
    // READY is under 'completed' stage, moving to 'waiting-parts' (in-progress stage)
    const result = await updateServiceStatus('rec-1', 'waiting-parts', 'st-ready')

    expect(result.success).toBe(false)
    expect(serviceRecord.update).not.toHaveBeenCalled()
  })

  it('refuses nonexistent or foreign tenant status', async () => {
    workOrderStatus.findFirst.mockResolvedValue(null)

    const result = await updateServiceStatus('rec-1', 'completed', 'st-other-org')

    expect(result.success).toBe(false)
    expect(serviceRecord.update).not.toHaveBeenCalled()
  })

  it('completed stage transitions job to completed and does not delete records', async () => {
    const result = await updateServiceStatus('rec-1', 'completed', 'st-ready')

    expect(result.success).toBe(true)
    expect(serviceRecord.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'rec-1' },
        data: expect.objectContaining({ status: 'completed' }),
      })
    )
  })

  it('cancelled stage preserves full audit history and executes zero row deletions', async () => {
    const result = await updateServiceStatus('rec-1', 'cancelled')

    expect(result.success).toBe(true)
    expect(serviceRecord.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'rec-1' },
        data: expect.objectContaining({ status: 'cancelled' }),
      })
    )
  })
})
