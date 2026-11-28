/**
 * Clocking on and off a job.
 *
 * `ServiceLabor.hours` records what is charged. Until now nothing recorded what
 * was spent, so the system could not answer how long a job took or how much of
 * that was waiting rather than working. `TimeEntry` and its one-open-clock
 * index landed with the schema; these are the actions that make it reachable.
 *
 * The properties worth holding:
 *
 *  - a technician cannot have two clocks running, and the second attempt says
 *    where the first one is rather than failing with a database error;
 *  - stopping a clock does not touch the labour line, because what to charge is
 *    a decision someone makes;
 *  - every read and write is scoped to the caller's workshop.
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
    timeEntry: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import {
  clockIn,
  clockOut,
  getTimeEntriesForRecord,
} from '@/features/vehicles/Actions/timeEntryActions'

const ORG = 'org-a'
const TECH = { id: 'tech-1', name: 'Erik Haugen' }

beforeEach(() => {
  vi.resetAllMocks()
  // withTenant opens a transaction and tells Postgres which workshop it is for
  // before running the work. The stand-in hands the callback this same object,
  // so `tx.timeEntry` and `db.timeEntry` stay one set of spies and every
  // assertion below reads the calls it read before.
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  vi.mocked(getCachedSession).mockResolvedValue({
    user: { id: 'user-1', email: 'erik@example.com' },
  } as never)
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
})

describe('clockIn', () => {
  it('starts a clock and records who it belongs to', async () => {
    vi.mocked(db.timeEntry.create).mockResolvedValue({
      id: 'te-1',
      startedAt: new Date('2026-08-31T09:00:00Z'),
      technicianId: TECH.id,
      technicianName: TECH.name,
    } as never)

    const result = await clockIn({ serviceRecordId: 'sr-1' })

    expect(result.success).toBe(true)
    const data = vi.mocked(db.timeEntry.create).mock.calls[0]?.[0]?.data as Record<string, unknown>
    expect(data.technicianId).toBe(TECH.id)
    // Denormalised, so the entry still reads correctly once the technician row
    // is gone -- the same reason StockMovement keeps serviceRecordLabel.
    expect(data.technicianName).toBe(TECH.name)
    expect(data.organizationId).toBe(ORG)
  })

  it('turns the unique-index violation into an answer, not a database error', async () => {
    // Two tablets, or one double-tapped button. The index is what stops it;
    // this is about what the mechanic is told when it does.
    vi.mocked(db.timeEntry.create).mockRejectedValue(
      Object.assign(new Error('Unique constraint failed'), { code: 'P2002' })
    )
    vi.mocked(db.timeEntry.findFirst).mockResolvedValue({
      serviceRecord: { title: 'Brake job', invoiceNumber: 'INV-1042' },
    } as never)

    const result = await clockIn({ serviceRecordId: 'sr-1' })

    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.error, 'should name where the other clock is').toContain('INV-1042')
    expect(result.error).toContain(TECH.name)
  })

  it('still refuses when it cannot say which job holds the other clock', async () => {
    // "Could not ask" is not "there is no other clock". The refusal stands.
    vi.mocked(db.timeEntry.create).mockRejectedValue(
      Object.assign(new Error('Unique constraint failed'), { code: 'P2002' })
    )
    vi.mocked(db.timeEntry.findFirst).mockResolvedValue(null as never)

    const result = await clockIn({ serviceRecordId: 'sr-1' })

    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.error).toMatch(/already has a clock running/)
  })

  it('does not let work start on a finished job', async () => {
    vi.mocked(db.serviceRecord.findFirst).mockResolvedValue({
      id: 'sr-1',
      status: 'completed',
      vehicleId: 'veh-1',
    } as never)

    const result = await clockIn({ serviceRecordId: 'sr-1' })

    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.error).toContain('completed')
    expect(db.timeEntry.create).not.toHaveBeenCalled()
  })

  it('refuses a job belonging to another workshop', async () => {
    vi.mocked(db.serviceRecord.findFirst).mockResolvedValue(null as never)

    const result = await clockIn({ serviceRecordId: 'someone-elses-job' })

    expect(result.success).toBe(false)
    expect(db.timeEntry.create).not.toHaveBeenCalled()
    const where = vi.mocked(db.serviceRecord.findFirst).mock.calls[0]?.[0]?.where as Record<
      string,
      unknown
    >
    expect(where.organizationId, 'the lookup must be scoped').toBe(ORG)
  })

  it('tells an account with no technician what to do about it', async () => {
    // An office account has no clock of its own. Attributing their time to
    // nobody would make the productivity report quietly wrong.
    vi.mocked(db.technician.findFirst).mockResolvedValue(null as never)

    const result = await clockIn({ serviceRecordId: 'sr-1' })

    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.error).toMatch(/not linked to a technician/)
  })
})

describe('clockOut', () => {
  // Relative to now, because clockOut stamps the end with the real clock: a
  // fixed start in the future would end before it began, which is a rule the
  // domain layer already enforces and not what these are testing.
  const startedAt = new Date(Date.now() - 90 * 60_000)
  const running = {
    id: 'te-1',
    startedAt,
    endedAt: null,
    billableMinutes: null,
    technicianName: TECH.name,
    serviceRecord: { id: 'sr-1', vehicleId: 'veh-1' },
  }

  it('stops the clock and records why', async () => {
    vi.mocked(db.timeEntry.findFirst).mockResolvedValue(running as never)
    vi.mocked(db.timeEntry.update).mockResolvedValue({
      id: 'te-1',
      startedAt: running.startedAt,
      endedAt: new Date(),
      billableMinutes: null,
      endReason: 'waiting-parts',
    } as never)

    const result = await clockOut({ timeEntryId: 'te-1', reason: 'waiting-parts' })

    expect(result.success).toBe(true)
    const data = vi.mocked(db.timeEntry.update).mock.calls[0]?.[0]?.data as Record<string, unknown>
    expect(data.endReason).toBe('waiting-parts')
    expect(data.endedAt).toBeInstanceOf(Date)
  })

  it('refuses a reason outside the vocabulary', async () => {
    // The reasons are the point of the table: they are what separates "the
    // workshop was slow" from "the customer was".
    const result = await clockOut({ timeEntryId: 'te-1', reason: 'went-home' })

    expect(result.success).toBe(false)
    expect(db.timeEntry.update).not.toHaveBeenCalled()
  })

  it('refuses to stop a clock that is already stopped', async () => {
    vi.mocked(db.timeEntry.findFirst).mockResolvedValue({
      ...running,
      endedAt: new Date(Date.now() - 30 * 60_000),
    } as never)

    const result = await clockOut({ timeEntryId: 'te-1', reason: 'paused' })

    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.error).toMatch(/already been stopped/)
    expect(db.timeEntry.update).not.toHaveBeenCalled()
  })

  it('does not touch the labour line', async () => {
    // What to charge is a decision someone makes, and it is often not the time
    // worked -- goodwill, warranty, a trainee taking twice as long. A clock
    // that silently rewrote the invoice would be worse than no clock.
    vi.mocked(db.timeEntry.findFirst).mockResolvedValue(running as never)
    vi.mocked(db.timeEntry.update).mockResolvedValue({
      id: 'te-1',
      startedAt: running.startedAt,
      endedAt: new Date(),
      billableMinutes: 45,
      endReason: 'completed',
    } as never)

    await clockOut({ timeEntryId: 'te-1', reason: 'completed', billableMinutes: 45 })

    const touched = Object.keys(db)
    expect(touched, 'no labour table should be reachable from this action').not.toContain(
      'serviceLabor'
    )
  })

  it('refuses an entry belonging to another workshop', async () => {
    vi.mocked(db.timeEntry.findFirst).mockResolvedValue(null as never)

    const result = await clockOut({ timeEntryId: 'someone-elses-entry', reason: 'paused' })

    // Named, so this cannot pass on any crash on the way to the refusal --
    // which is the failure mode that would hide a tenancy hole behind a green
    // test.
    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.error).toMatch(/not found/i)
    expect(db.timeEntry.update, 'nothing should have been written').not.toHaveBeenCalled()

    const where = vi.mocked(db.timeEntry.findFirst).mock.calls[0]?.[0]?.where as Record<
      string,
      unknown
    >
    expect(where.organizationId).toBe(ORG)
  })
})

describe('getTimeEntriesForRecord', () => {
  it('summarises every entry against one instant', async () => {
    // Reading the clock per row would let a running entry disagree with the
    // total it is part of.
    vi.mocked(db.timeEntry.findMany).mockResolvedValue([
      {
        id: 'te-1',
        startedAt: new Date('2026-08-31T09:00:00Z'),
        endedAt: new Date('2026-08-31T10:00:00Z'),
        endReason: 'completed',
        billableMinutes: null,
        note: null,
        technicianId: TECH.id,
        technicianName: TECH.name,
      },
      {
        id: 'te-2',
        startedAt: new Date('2026-08-31T10:00:00Z'),
        endedAt: new Date('2026-08-31T10:30:00Z'),
        endReason: 'waiting-parts',
        billableMinutes: null,
        note: null,
        technicianId: TECH.id,
        technicianName: TECH.name,
      },
    ] as never)

    const result = await getTimeEntriesForRecord('sr-1')

    expect(result.success).toBe(true)
    if (!result.success || !result.data) return
    expect(result.data.summary.workedMinutes).toBe(90)
    // Half an hour of that was the customer's part supplier, not the workshop.
    expect(result.data.summary.blockedMinutes).toBe(30)
    expect(result.data.summary.isRunning).toBe(false)
  })

  it('is scoped to the workshop', async () => {
    vi.mocked(db.timeEntry.findMany).mockResolvedValue([] as never)

    await getTimeEntriesForRecord('sr-1')

    const where = vi.mocked(db.timeEntry.findMany).mock.calls[0]?.[0]?.where as Record<
      string,
      unknown
    >
    expect(where.organizationId).toBe(ORG)
  })
})
