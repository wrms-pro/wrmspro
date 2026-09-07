/**
 * Worked hours beside charged hours.
 *
 * The technician report has always summed `ServiceLabor.hours` -- what went on
 * the invoice. That was the only thing the data could answer. `TimeEntry`
 * answers what the job actually took, and the gap between the two is the
 * productivity question the requirement is about.
 *
 * The properties worth pinning are the ones where a plausible implementation
 * quietly lies:
 *
 *  - "we did not measure" must not render as 0.0 hours;
 *  - a technician who clocked time without owning a job must still appear,
 *    because helping on someone else's car is the ordinary case and dropping
 *    them hides exactly the hours the clock exists to surface;
 *  - both sides are scoped to the workshop.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({
  db: {
    serviceRecord: { findMany: vi.fn() },
    timeEntry: { findMany: vi.fn() },
    // Read for `dailyCapacity`, which the utilisation figure divides by.
    technician: { findMany: vi.fn() },
    // The report queries declare the tenant themselves now, so each one
    // opens a transaction. It hands back this same object, so the model
    // spies below are the ones the queries reach.
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { db } from '@/lib/db'
import { queryTechnicianReport } from '@/features/reports/Lib/reportQueries'

const ORG = 'org-a'
const START = new Date('2026-08-01T00:00:00Z')
const END = new Date('2026-08-31T23:59:59Z')

/** A closed entry of `minutes`, well inside the window. */
function entry(technicianId: string, minutes: number, endReason = 'completed') {
  const startedAt = new Date('2026-08-10T09:00:00Z')
  return {
    technicianId,
    technicianName: 'Erik',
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
  // An eight-hour day, which is the schema default.
  vi.mocked(db.technician.findMany).mockResolvedValue([
    { id: 'tech-1', dailyCapacity: 480 },
    { id: 'tech-2', dailyCapacity: 480 },
  ] as never)
})

describe('queryTechnicianReport', () => {
  it('reports worked hours alongside the hours that were charged', async () => {
    vi.mocked(db.serviceRecord.findMany).mockResolvedValue([
      {
        techName: null,
        technicianId: 'tech-1',
        technician: { name: 'Erik' },
        totalAmount: 500,
        cost: 0,
        laborItems: [{ hours: 2 }],
      },
    ] as never)
    // Two hours charged, three worked: the job took longer than it billed.
    vi.mocked(db.timeEntry.findMany).mockResolvedValue([entry('tech-1', 180)] as never)

    const report = await queryTechnicianReport(ORG, START, END)
    const erik = report.technicians[0]

    expect(erik.totalLaborHours, 'what was invoiced').toBe(2)
    expect(erik.workedHours, 'what the clock recorded').toBe(3)
  })

  it('says null, not zero, when nothing was clocked', async () => {
    // "We did not measure" and "it took no time" are different answers.
    // Rendering the first as 0.0 is how a report starts lying.
    vi.mocked(db.serviceRecord.findMany).mockResolvedValue([
      {
        techName: 'Legacy Name',
        technicianId: null,
        technician: null,
        totalAmount: 100,
        cost: 0,
        laborItems: [{ hours: 1 }],
      },
    ] as never)

    const report = await queryTechnicianReport(ORG, START, END)

    expect(report.technicians[0].workedHours).toBeNull()
    expect(report.technicians[0].blockedHours).toBeNull()
    expect(report.totalWorkedHours).toBeNull()
  })

  it('separates waiting from working', async () => {
    // The distinction the old status set could not draw, and the reason the
    // end reasons exist: it is what separates "the workshop was slow" from
    // "the customer was".
    vi.mocked(db.timeEntry.findMany).mockResolvedValue([
      entry('tech-1', 120, 'completed'),
      entry('tech-1', 60, 'waiting-parts'),
    ] as never)

    const report = await queryTechnicianReport(ORG, START, END)
    const erik = report.technicians[0]

    expect(erik.workedHours, 'all time on the clock').toBe(3)
    expect(erik.blockedHours, 'of which waiting on parts').toBe(1)
  })

  it('includes a technician who clocked time but owns no job in the window', async () => {
    // Helping on someone else's car. Dropping them would hide exactly the
    // hours the clock exists to surface.
    vi.mocked(db.serviceRecord.findMany).mockResolvedValue([] as never)
    vi.mocked(db.timeEntry.findMany).mockResolvedValue([entry('tech-2', 90)] as never)

    const report = await queryTechnicianReport(ORG, START, END)

    expect(report.technicians).toHaveLength(1)
    expect(report.technicians[0].jobCount).toBe(0)
    expect(report.technicians[0].workedHours).toBe(1.5)
    // By name, not "Unassigned". The name is denormalised onto every entry for
    // exactly this, and reading it was skipped -- so anyone whose week was
    // spent helping on other people's cars appeared nameless.
    expect(report.technicians[0].techName).toBe('Erik')
  })

  it('keeps two such technicians apart instead of merging them', async () => {
    // Both own no job in the window, so both take the fallback name. When that
    // was a constant they rendered as two identical "Unassigned" rows -- and
    // the table is keyed on techName, so React saw one.
    vi.mocked(db.serviceRecord.findMany).mockResolvedValue([] as never)
    vi.mocked(db.timeEntry.findMany).mockResolvedValue([
      entry('tech-1', 90),
      { ...entry('tech-2', 60), technicianName: 'Ida' },
    ] as never)

    const report = await queryTechnicianReport(ORG, START, END)

    expect(report.technicians.map((t) => t.techName).sort()).toEqual(['Erik', 'Ida'])
  })

  it('flags a clock still running', async () => {
    // A running clock means the figure below it is still moving. Saying so is
    // the difference between a number that is wrong and one that is provisional.
    vi.mocked(db.timeEntry.findMany).mockResolvedValue([
      {
        technicianId: 'tech-1',
        technicianName: 'Erik',
        startedAt: new Date(Date.now() - 30 * 60_000),
        endedAt: null,
        endReason: null,
        billableMinutes: null,
      },
    ] as never)

    const report = await queryTechnicianReport(ORG, START, END)

    expect(report.technicians[0].hasRunningClock).toBe(true)
  })

  it('scopes both sides to the workshop and to the window', async () => {
    await queryTechnicianReport(ORG, START, END)

    const where = vi.mocked(db.timeEntry.findMany).mock.calls[0]?.[0]?.where as Record<
      string,
      unknown
    >
    expect(where.organizationId).toBe(ORG)
    expect(where.startedAt).toEqual({ gte: START, lte: END })
  })
})

describe('utilisation against dailyCapacity', () => {
  it('reports clocked time as a share of the technician’s own day', async () => {
    // Six hours against the eight-hour default.
    vi.mocked(db.timeEntry.findMany).mockResolvedValue([entry('tech-1', 360)] as never)

    const report = await queryTechnicianReport(ORG, START, END)

    expect(report.technicians[0].utilisationPercent).toBe(75)
    expect(report.technicians[0].daysWorked).toBe(1)
  })

  it('measures a part-timer against their own capacity', async () => {
    // The whole reason capacity is a column rather than a constant. Four hours
    // is a full day for someone on a four-hour contract, and dividing by 480
    // would file them as permanently half idle.
    vi.mocked(db.technician.findMany).mockResolvedValue([
      { id: 'tech-1', dailyCapacity: 240 },
    ] as never)
    vi.mocked(db.timeEntry.findMany).mockResolvedValue([entry('tech-1', 240)] as never)

    const report = await queryTechnicianReport(ORG, START, END)

    expect(report.technicians[0].utilisationPercent).toBe(100)
  })

  it('reads the capacity of the technician the entry belongs to', async () => {
    // Two people with different contracts, one report. Reading the first row
    // for everyone is the kind of bug that looks right on a single-technician
    // workshop and is wrong everywhere else.
    vi.mocked(db.technician.findMany).mockResolvedValue([
      { id: 'tech-1', dailyCapacity: 480 },
      { id: 'tech-2', dailyCapacity: 240 },
    ] as never)
    vi.mocked(db.timeEntry.findMany).mockResolvedValue([
      entry('tech-1', 240),
      { ...entry('tech-2', 240), technicianName: 'Ida' },
    ] as never)

    const report = await queryTechnicianReport(ORG, START, END)
    const byName = new Map(report.technicians.map((t) => [t.techName, t]))

    expect(byName.get('Erik')?.utilisationPercent).toBe(50)
    expect(byName.get('Ida')?.utilisationPercent).toBe(100)
  })

  it('is null for a legacy row with no technician to read a capacity from', async () => {
    // Free-text `techName` rows predate the Technician table. Measuring them
    // against a guessed capacity would invent a number.
    vi.mocked(db.timeEntry.findMany).mockResolvedValue([
      { ...entry('tech-1', 240), technicianId: null, technicianName: 'Legacy Name' },
    ] as never)

    const report = await queryTechnicianReport(ORG, START, END)

    expect(report.technicians[0].utilisationPercent).toBeNull()
  })

  it('is null when nothing was clocked, like the hours beside it', async () => {
    vi.mocked(db.serviceRecord.findMany).mockResolvedValue([
      {
        techName: null,
        technicianId: 'tech-1',
        technician: { name: 'Erik' },
        totalAmount: 100,
        cost: 0,
        laborItems: [{ hours: 1 }],
      },
    ] as never)

    const report = await queryTechnicianReport(ORG, START, END)

    expect(report.technicians[0].utilisationPercent).toBeNull()
    expect(report.technicians[0].daysWorked).toBeNull()
  })

  it('reads capacities scoped to the workshop', async () => {
    await queryTechnicianReport(ORG, START, END)

    expect(vi.mocked(db.technician.findMany)).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: ORG } })
    )
  })
})
