import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({
  db: {
    serviceRecord: { findMany: vi.fn() },
    timeEntry: { findMany: vi.fn() },
    // The report queries declare the tenant themselves now, so each one
    // opens a transaction. It hands back this same object, so the model
    // spies below are the ones the queries reach.
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { db } from '@/lib/db'
import { queryJobAnalyticsReport } from '@/features/reports/Lib/reportQueries'

const ORG = 'org-a'
const START = new Date('2026-08-01T00:00:00Z')
const END = new Date('2026-08-31T23:59:59Z')

function entry(serviceRecordId: string, minutes: number, endReason = 'completed') {
  const startedAt = new Date('2026-08-10T09:00:00Z')
  return {
    serviceRecordId,
    startedAt,
    endedAt: new Date(startedAt.getTime() + minutes * 60_000),
    endReason,
    billableMinutes: null,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  vi.mocked(db.serviceRecord.findMany).mockResolvedValue([] as never)
  vi.mocked(db.timeEntry.findMany).mockResolvedValue([] as never)
})

describe('queryJobAnalyticsReport', () => {
  it('reports average worked hours per service type', async () => {
    vi.mocked(db.serviceRecord.findMany).mockResolvedValue([
      {
        id: 'job-1',
        startDateTime: new Date('2026-08-15T12:00:00Z'),
        type: 'Brake Pad Replacement',
        totalAmount: 100,
        cost: 0,
        laborItems: [{ hours: 2 }],
      },
      {
        id: 'job-2',
        startDateTime: new Date('2026-08-15T12:00:00Z'),
        type: 'Brake Pad Replacement',
        totalAmount: 100,
        cost: 0,
        laborItems: [{ hours: 2 }],
      },
    ] as never)

    // Job 1 took 120 mins (2h), Job 2 took 60 mins (1h). Average should be 1.5h
    vi.mocked(db.timeEntry.findMany).mockResolvedValue([
      entry('job-1', 120),
      entry('job-2', 60),
    ] as never)

    const report = await queryJobAnalyticsReport(ORG, START, END)
    const brakes = report.topServiceTypes.find((t) => t.type === 'Brake Pad Replacement')

    expect(brakes).toBeDefined()
    expect(brakes!.avgHours, 'what was invoiced').toBe(2)
    expect(brakes!.avgWorkedHours, 'average of clock recorded').toBe(1.5)
  })

  it('says null, not zero, when no jobs of a type were timed', async () => {
    vi.mocked(db.serviceRecord.findMany).mockResolvedValue([
      {
        id: 'job-1',
        startDateTime: new Date('2026-08-15T12:00:00Z'),
        type: 'Oil Change',
        totalAmount: 50,
        cost: 0,
        laborItems: [{ hours: 1 }],
      },
    ] as never)

    const report = await queryJobAnalyticsReport(ORG, START, END)
    const oilChange = report.topServiceTypes[0]

    expect(oilChange.avgWorkedHours).toBeNull()
    expect(oilChange.avgBlockedHours).toBeNull()
  })

  it('computes averages correctly when some jobs have time entries and others do not', async () => {
    vi.mocked(db.serviceRecord.findMany).mockResolvedValue([
      {
        id: 'job-1',
        startDateTime: new Date('2026-08-15T12:00:00Z'),
        type: 'Diagnostic',
        totalAmount: 150,
        cost: 0,
        laborItems: [{ hours: 1 }],
      },
      {
        id: 'job-2',
        startDateTime: new Date('2026-08-15T12:00:00Z'),
        type: 'Diagnostic',
        totalAmount: 150,
        cost: 0,
        laborItems: [{ hours: 1 }],
      },
    ] as never)

    // Job 1 took 120 mins. Job 2 has no entries.
    // Total worked is 120 mins (2h). Across 2 jobs, the average should be 1h.
    vi.mocked(db.timeEntry.findMany).mockResolvedValue([entry('job-1', 120)] as never)

    const report = await queryJobAnalyticsReport(ORG, START, END)
    const diagnostic = report.topServiceTypes[0]

    expect(diagnostic.count).toBe(2)
    expect(diagnostic.avgWorkedHours).toBe(1)
  })

  it('separates blocked time from worked time in the averages', async () => {
    vi.mocked(db.serviceRecord.findMany).mockResolvedValue([
      {
        id: 'job-1',
        startDateTime: new Date('2026-08-15T12:00:00Z'),
        type: 'Engine Rebuild',
        totalAmount: 2000,
        cost: 0,
        laborItems: [{ hours: 10 }],
      },
    ] as never)

    // Job took 5 hours total, but 2 hours of it was waiting on parts
    vi.mocked(db.timeEntry.findMany).mockResolvedValue([
      entry('job-1', 180, 'completed'),
      entry('job-1', 120, 'waiting-parts'),
    ] as never)

    const report = await queryJobAnalyticsReport(ORG, START, END)
    const engine = report.topServiceTypes[0]

    expect(engine.avgWorkedHours).toBe(5)
    expect(engine.avgBlockedHours).toBe(2)
  })

  it('flags a clock still running for the service type', async () => {
    vi.mocked(db.serviceRecord.findMany).mockResolvedValue([
      {
        id: 'job-1',
        startDateTime: new Date('2026-08-15T12:00:00Z'),
        type: 'Alignment',
        totalAmount: 100,
        cost: 0,
        laborItems: [{ hours: 1 }],
      },
    ] as never)

    vi.mocked(db.timeEntry.findMany).mockResolvedValue([
      {
        serviceRecordId: 'job-1',
        startedAt: new Date(Date.now() - 30 * 60_000),
        endedAt: null,
        endReason: null,
        billableMinutes: null,
      },
    ] as never)

    const report = await queryJobAnalyticsReport(ORG, START, END)
    const alignment = report.topServiceTypes[0]

    expect(alignment.hasRunningClock).toBe(true)
  })
})
