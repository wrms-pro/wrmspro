import { describe, it, expect, vi, beforeEach } from 'vitest'

const appSetting = { findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn() }
const workshopClosure = {
  findMany: vi.fn(),
  findFirst: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}
const technicianAbsence = {
  findMany: vi.fn(),
  findFirst: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}
const technician = { findFirst: vi.fn() }

vi.mock('@/lib/tenant-db', () => ({
  withTenant: async (_orgId: string, fn: (tx: any) => Promise<unknown>) => {
    return fn({ appSetting, workshopClosure, technicianAbsence, technician })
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
  getOpeningHours,
  saveOpeningHours,
  setClosuresEnabled,
} from '@/features/workshop-calendar/Actions/openingHoursActions'
import {
  createClosure,
  deleteClosure,
  listClosures,
} from '@/features/workshop-calendar/Actions/closureActions'
import { createAbsence } from '@/features/workshop-calendar/Actions/absenceActions'
import { defaultWeek } from '@/features/workshop-calendar/Lib/calendar'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('calendar actions', () => {
  describe('openingHoursActions', () => {
    it('returns default week when no setting is saved', async () => {
      appSetting.findUnique.mockResolvedValue(null)
      const res = await getOpeningHours()
      expect(res.success).toBe(true)
      expect(res.data).toHaveLength(7)
      expect(res.data[1].open).toBe(true) // Monday open
      expect(res.data[0].open).toBe(false) // Sunday closed
    })

    it('saves week hours into AppSetting', async () => {
      const week = defaultWeek('08:30', '16:30', false)
      appSetting.upsert.mockResolvedValue({})

      const res = await saveOpeningHours(week)
      expect(res.success).toBe(true)
      expect(appSetting.upsert).toHaveBeenCalledWith({
        where: { organizationId_key: { organizationId: 'org-1', key: 'workshop.openingHours' } },
        create: {
          userId: 'user-1',
          organizationId: 'org-1',
          key: 'workshop.openingHours',
          value: JSON.stringify(week),
        },
        update: { value: JSON.stringify(week) },
      })
    })

    it('toggles master closures switch', async () => {
      appSetting.upsert.mockResolvedValue({})
      const res = await setClosuresEnabled(false)
      expect(res.success).toBe(true)
      expect(appSetting.upsert).toHaveBeenCalledWith({
        where: { organizationId_key: { organizationId: 'org-1', key: 'workshop.closuresEnabled' } },
        create: {
          userId: 'user-1',
          organizationId: 'org-1',
          key: 'workshop.closuresEnabled',
          value: 'false',
        },
        update: { value: 'false' },
      })
    })
  })

  describe('closureActions', () => {
    it('lists closures for the organization', async () => {
      workshopClosure.findMany.mockResolvedValue([
        {
          id: 'c-1',
          name: 'Public Holiday Closure',
          startDate: new Date('2026-12-25T00:00:00.000Z'),
          endDate: new Date('2026-12-25T00:00:00.000Z'),
          startTime: null,
          endTime: null,
          repeatsYearly: true,
        },
      ])

      const res = await listClosures()
      expect(res.success).toBe(true)
      expect(res.data).toHaveLength(1)
      expect(res.data[0].startDate).toBe('2026-12-25')
      expect(res.data[0].repeatsYearly).toBe(true)
    })

    it('creates closure with proper date parsing', async () => {
      workshopClosure.create.mockResolvedValue({
        id: 'c-new',
        name: 'Staff Training',
        startDate: new Date('2026-11-30T00:00:00.000Z'),
        endDate: new Date('2026-11-30T00:00:00.000Z'),
        startTime: '13:00',
        endTime: '17:00',
        repeatsYearly: false,
      })

      const res = await createClosure({
        name: 'Staff Training',
        startDate: '2026-11-30',
        endDate: '2026-11-30',
        startTime: '13:00',
        endTime: '17:00',
        repeatsYearly: false,
      })

      expect(res.success).toBe(true)
      expect(workshopClosure.create).toHaveBeenCalledWith({
        data: {
          organizationId: 'org-1',
          name: 'Staff Training',
          startDate: expect.any(Date),
          endDate: expect.any(Date),
          startTime: '13:00',
          endTime: '17:00',
          repeatsYearly: false,
        },
      })
    })

    it('deletes closure safely scoping to organization', async () => {
      workshopClosure.findFirst.mockResolvedValue({ id: 'c-1', name: 'To Delete' })
      workshopClosure.delete.mockResolvedValue({})

      const res = await deleteClosure('c-1')
      expect(res.success).toBe(true)
      expect(workshopClosure.delete).toHaveBeenCalledWith({ where: { id: 'c-1' } })
    })
  })

  describe('absenceActions', () => {
    it('creates leave checking technician belongs to organization', async () => {
      technician.findFirst.mockResolvedValue({ id: 'tech-1', name: 'Alice Smith' })
      technicianAbsence.create.mockResolvedValue({
        id: 'abs-1',
        technicianId: 'tech-1',
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        endDate: new Date('2026-12-05T00:00:00.000Z'),
        startTime: null,
        endTime: null,
        reason: 'holiday',
        note: 'Annual leave',
      })

      const res = await createAbsence({
        technicianId: 'tech-1',
        startDate: '2026-12-01',
        endDate: '2026-12-05',
        reason: 'holiday',
        note: 'Annual leave',
      })

      expect(res.success).toBe(true)
      expect(res.data.technicianName).toBe('Alice Smith')
    })

    it('rejects leave for invalid or cross-tenant technician', async () => {
      technician.findFirst.mockResolvedValue(null)

      const res = await createAbsence({
        technicianId: 'tech-alien',
        startDate: '2026-12-01',
        endDate: '2026-12-05',
        reason: 'holiday',
      })

      expect(res.success).toBe(false)
      expect(res.error).toBe('Technician not found')
      expect(technicianAbsence.create).not.toHaveBeenCalled()
    })
  })
})
