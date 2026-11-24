/**
 * One clock per person, and what a second start does.
 *
 * clock-in-out.test.ts covers the unique-index answer and stopping with a
 * reason. These are the rules layered on top for the Timesheets work:
 *
 *  - starting the job that is already running is a no-op, not an error and
 *    not a second entry;
 *  - starting another job is refused, naming it, unless the caller asked to
 *    switch -- then the first clock stops, conditionally on still running,
 *    before the second starts, in the same transaction;
 *  - a deactivated technician cannot start a clock;
 *  - the surface that clocked is recorded, and "manual" cannot be claimed
 *    through the clock;
 *  - stopping your own clock when none is running is harmless.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn().mockResolvedValue(undefined),
  logAuditAfterResponse: vi.fn(),
}))
vi.mock('@/lib/db', () => ({
  db: {
    user: { findUnique: vi.fn() },
    technician: { findFirst: vi.fn() },
    serviceRecord: { findFirst: vi.fn() },
    timeEntry: { create: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { logAuditAfterResponse } from '@/lib/audit'
import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { clockIn, stopMyClock } from '@/features/vehicles/Actions/timeEntryActions'

const ORG = 'org-a'
const TECH = { id: 'tech-1', name: 'Erik Haugen', isActive: true }
const CREATED = {
  id: 'te-new',
  startedAt: new Date('2026-09-25T09:00:00Z'),
  technicianId: TECH.id,
  technicianName: TECH.name,
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  vi.mocked(getCachedSession).mockResolvedValue({ user: { id: 'user-1' } } as never)
  vi.mocked(getCachedMembership).mockResolvedValue({
    organizationId: ORG,
    role: 'owner',
    roleId: null,
    customRole: null,
  } as never)
  vi.mocked(db.user.findUnique).mockResolvedValue({ isSuperAdmin: false } as never)
  vi.mocked(db.technician.findFirst).mockResolvedValue(TECH as never)
  vi.mocked(db.serviceRecord.findFirst).mockResolvedValue({
    id: 'sr-1',
    status: 'in-progress',
    vehicleId: 'veh-1',
  } as never)
  vi.mocked(db.timeEntry.findFirst).mockResolvedValue(null as never)
  vi.mocked(db.timeEntry.create).mockResolvedValue(CREATED as never)
  vi.mocked(db.timeEntry.updateMany).mockResolvedValue({ count: 1 } as never)
})

const runningOn = (serviceRecordId: string) => ({
  id: 'te-open',
  startedAt: new Date('2026-09-25T08:00:00Z'),
  technicianId: TECH.id,
  technicianName: TECH.name,
  serviceRecordId,
  serviceRecord: { title: 'Timing belt', invoiceNumber: 'INV-2001', vehicleId: 'veh-2' },
})

describe('clockIn', () => {
  it('treats a second start on the running job as a no-op', async () => {
    vi.mocked(db.timeEntry.findFirst).mockResolvedValue(runningOn('sr-1') as never)

    const result = await clockIn({ serviceRecordId: 'sr-1' })

    expect(result.success).toBe(true)
    expect(result.data).toMatchObject({ id: 'te-open', alreadyRunning: true, switchedFrom: null })
    expect(db.timeEntry.create).not.toHaveBeenCalled()
    expect(db.timeEntry.updateMany).not.toHaveBeenCalled()
    await flush()
    // Nothing changed, so nothing is logged.
    expect(logAuditAfterResponse).not.toHaveBeenCalled()
  })

  it('refuses to start while another job is running, and says which one', async () => {
    vi.mocked(db.timeEntry.findFirst).mockResolvedValue(runningOn('sr-2') as never)

    const result = await clockIn({ serviceRecordId: 'sr-1' })

    expect(result.success).toBe(false)
    expect(result.code).toBe('CONFLICT')
    expect(result.error).toContain('INV-2001')
    expect(result.error).toMatch(/Switch to this job/)
    expect(db.timeEntry.create).not.toHaveBeenCalled()
    expect(db.timeEntry.updateMany).not.toHaveBeenCalled()
  })

  it('switches: stops the other clock, then starts this one', async () => {
    vi.mocked(db.timeEntry.findFirst).mockResolvedValue(runningOn('sr-2') as never)
    const order: string[] = []
    vi.mocked(db.timeEntry.updateMany).mockImplementation((async () => {
      order.push('stop')
      return { count: 1 }
    }) as never)
    vi.mocked(db.timeEntry.create).mockImplementation((async () => {
      order.push('start')
      return CREATED
    }) as never)

    const result = await clockIn({ serviceRecordId: 'sr-1', switch: true })

    expect(result.success).toBe(true)
    expect(order).toEqual(['stop', 'start'])
    // Conditional on still running: a stop that landed first is not overwritten.
    expect(vi.mocked(db.timeEntry.updateMany).mock.calls[0][0]).toMatchObject({
      where: { id: 'te-open', organizationId: ORG, endedAt: null },
      data: { endReason: 'paused' },
    })
    // Both halves ran in one transaction.
    expect(db.$transaction).toHaveBeenCalledTimes(1)
    expect(result.data?.switchedFrom).toEqual({ id: 'te-open', job: 'INV-2001' })
    await flush()
    const event = vi.mocked(logAuditAfterResponse).mock.calls[0]?.[1] as {
      message: string
      metadata: object
    }
    expect(event.message).toMatch(/switched jobs from INV-2001/)
    expect(event.metadata).toEqual({ stoppedEntryId: 'te-open' })
  })

  it('does not let a deactivated technician start a clock', async () => {
    vi.mocked(db.technician.findFirst).mockResolvedValue({ ...TECH, isActive: false } as never)

    const result = await clockIn({ serviceRecordId: 'sr-1' })

    expect(result.success).toBe(false)
    expect(result.error).toMatch(/deactivated/)
    expect(db.timeEntry.create).not.toHaveBeenCalled()
  })

  it('records which surface clocked on, defaulting to the browser', async () => {
    await clockIn({ serviceRecordId: 'sr-1', source: 'app' })
    await clockIn({ serviceRecordId: 'sr-1' })
    const sources = vi
      .mocked(db.timeEntry.create)
      .mock.calls.map((call) => (call[0].data as { source: string }).source)
    expect(sources).toEqual(['app', 'web'])
  })

  it('will not let the clock claim to be a manual entry', async () => {
    const result = await clockIn({ serviceRecordId: 'sr-1', source: 'manual' })
    expect(result.success).toBe(false)
    expect(result.code).toBe('VALIDATION_ERROR')
    expect(db.timeEntry.create).not.toHaveBeenCalled()
  })
})

describe('stopMyClock', () => {
  it('is harmless for an account with no technician', async () => {
    vi.mocked(db.technician.findFirst).mockResolvedValue(null as never)
    const result = await stopMyClock()
    expect(result).toEqual({ success: true, data: null })
  })

  it('is harmless when no clock is running', async () => {
    const result = await stopMyClock()
    expect(result).toEqual({ success: true, data: null })
    expect(db.timeEntry.updateMany).not.toHaveBeenCalled()
    await flush()
    expect(logAuditAfterResponse).not.toHaveBeenCalled()
  })

  it('stops the running clock, conditionally on it still running', async () => {
    vi.mocked(db.timeEntry.findFirst).mockResolvedValue({
      id: 'te-open',
      startedAt: new Date(Date.now() - 42 * 60_000),
      technicianName: TECH.name,
      serviceRecord: { vehicleId: 'veh-2' },
    } as never)

    const result = await stopMyClock()

    expect(result.data).toMatchObject({ id: 'te-open', workedMinutes: 42 })
    expect(vi.mocked(db.timeEntry.updateMany).mock.calls[0][0]).toMatchObject({
      where: { id: 'te-open', organizationId: ORG, endedAt: null },
    })
    expect(vi.mocked(db.technician.findFirst).mock.calls[0][0]).toMatchObject({
      where: { userId: 'user-1', organizationId: ORG },
    })
  })

  it('becomes a no-op when another device stopped it first', async () => {
    vi.mocked(db.timeEntry.findFirst).mockResolvedValue({
      id: 'te-open',
      startedAt: new Date(),
      technicianName: TECH.name,
      serviceRecord: null,
    } as never)
    vi.mocked(db.timeEntry.updateMany).mockResolvedValue({ count: 0 } as never)

    const result = await stopMyClock()

    expect(result).toEqual({ success: true, data: null })
  })
})
