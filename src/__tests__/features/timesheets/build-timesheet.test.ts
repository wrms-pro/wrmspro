/**
 * The Timesheets page and its CSV, from fixed rows and a fixed `now`.
 *
 * What is pinned here is agreement: the grid, the day groups, the headline
 * figures and the CSV are all derived from the same rows, and must tell the
 * same story about the same week. Plus the payroll file's shape -- its columns,
 * its escaping, and that free text cannot become a spreadsheet formula.
 */
import { describe, expect, it } from 'vitest'
import {
  buildTimesheetView,
  CSV_HEADERS,
  type TimesheetEntryRow,
  timesheetCsv,
  timesheetCsvRows,
} from '@/features/timesheets/Lib/buildTimesheet'
import { csvCell, toCsv } from '@/lib/csv'

const WEEK = { from: '2026-09-21', to: '2026-09-27' }
const NOW = new Date('2026-09-23T12:00:00Z')

const JOB = {
  id: 'sr-1',
  title: 'Brake job',
  invoiceNumber: 'INV-1042',
  vehicleId: 'veh-1',
  vehicle: { make: 'Toyota', model: 'Hilux', year: 2019, licensePlate: 'ABC123' },
}

function row(overrides: Partial<TimesheetEntryRow>): TimesheetEntryRow {
  return {
    id: 'e',
    startedAt: new Date('2026-09-21T08:00:00Z'),
    endedAt: new Date('2026-09-21T10:00:00Z'),
    endReason: 'paused',
    note: null,
    source: 'web',
    technicianId: 'A',
    technicianName: 'Aroha',
    adjustedByName: null,
    adjustedAt: null,
    serviceRecord: JOB,
    ...overrides,
  }
}

const TECHNICIANS = [
  { id: 'A', name: 'Aroha', isActive: true },
  { id: 'B', name: 'Ben', isActive: true },
  { id: 'C', name: 'Carys', isActive: false },
  { id: 'D', name: 'Dev', isActive: false },
]

describe('buildTimesheetView', () => {
  const entries = [
    row({ id: 'a1' }),
    // A night shift, Tuesday 22:00 to Wednesday 02:00.
    row({
      id: 'a2',
      startedAt: new Date('2026-09-22T22:00:00Z'),
      endedAt: new Date('2026-09-23T02:00:00Z'),
      source: 'manual',
      adjustedByName: 'Mere Manager',
    }),
    // Carys is inactive but has time, so she appears.
    row({ id: 'c1', technicianId: 'C', technicianName: 'Carys' }),
    // Started last Sunday night, ran into Monday.
    row({
      id: 'x1',
      technicianId: 'B',
      technicianName: 'Ben',
      startedAt: new Date('2026-09-20T23:00:00Z'),
      endedAt: new Date('2026-09-21T01:00:00Z'),
    }),
  ]
  const running = row({
    id: 'r1',
    technicianId: 'B',
    technicianName: 'Ben',
    startedAt: new Date('2026-09-23T11:00:00Z'),
    endedAt: null,
  })

  const view = buildTimesheetView({
    entries: [running, ...entries],
    openEntries: [running],
    technicians: TECHNICIANS,
    range: WEEK,
    timeZone: 'UTC',
    now: NOW,
  })

  it('has a row per active technician, and inactive ones only when they have time', () => {
    expect(view.rows.map((r) => r.name)).toEqual(['Aroha', 'Ben', 'Carys'])
    expect(view.kpis.roster).toBe(2)
  })

  it('splits the night shift across the grid but lists it once, under its start day', () => {
    const aroha = view.rows.find((r) => r.key === 'A')
    expect(aroha?.days['2026-09-22']).toBe(120)
    expect(aroha?.days['2026-09-23']).toBe(120)
    const tuesday = view.groups.find((g) => g.day === '2026-09-22')
    expect(tuesday?.entries.map((e) => e.id)).toEqual(['a2'])
    expect(tuesday?.entries[0]).toMatchObject({ minutes: 240, crossesMidnight: true })
  })

  it('files a stretch that began before the range under the range’s first day', () => {
    const monday = view.groups.find((g) => g.day === '2026-09-21')
    const carried = monday?.entries.find((e) => e.id === 'x1')
    expect(carried?.startedBeforeRange).toBe(true)
    // Only Monday's hour counts toward the week.
    expect(view.rows.find((r) => r.key === 'B')?.days['2026-09-21']).toBe(60)
  })

  it('makes every day subtotal equal its grid column, and all of them the total', () => {
    for (const group of view.groups) {
      const column = view.rows.reduce((sum, r) => sum + (r.days[group.day] ?? 0), 0)
      expect(group.totalMinutes, group.day).toBe(column)
    }
    const groupsTotal = view.groups.reduce((sum, g) => sum + g.totalMinutes, 0)
    const rowsTotal = view.rows.reduce((sum, r) => sum + r.totalMinutes, 0)
    expect(groupsTotal).toBe(view.kpis.totalMinutes)
    expect(rowsTotal).toBe(view.kpis.totalMinutes)
    // 120 + 240 + 120 + 60 (Ben's Monday part) + 60 running.
    expect(view.kpis.totalMinutes).toBe(600)
  })

  it('lists days newest first and entries newest first within a day', () => {
    expect(view.groups.map((g) => g.day)).toEqual(['2026-09-23', '2026-09-22', '2026-09-21'])
    const monday = view.groups.find((g) => g.day === '2026-09-21')
    const starts = monday?.entries.map((e) => e.startedAt.getTime()) ?? []
    expect([...starts].sort((a, b) => b - a)).toEqual(starts)
  })

  it('gives a heading to a day reached only by the tail of a night shift', () => {
    const wednesday = view.groups.find((g) => g.day === '2026-09-23')
    expect(wednesday?.totalMinutes).toBe(120 + 60)
  })

  it('shows who is on the clock, from the open entries', () => {
    expect(view.kpis.onTheClock).toBe(1)
    expect(view.running).toEqual([
      expect.objectContaining({
        technicianName: 'Ben',
        job: { id: 'sr-1', label: 'INV-1042 · Brake job', href: '/vehicles/veh-1/service/sr-1' },
      }),
    ])
  })

  it('marks source and who adjusted an entry', () => {
    const manual = view.groups.flatMap((g) => g.entries).find((e) => e.id === 'a2')
    expect(manual).toMatchObject({ source: 'manual', adjustedByName: 'Mere Manager' })
  })

  it('draws day columns up to 31 days and none beyond', () => {
    expect(view.gridDays).toHaveLength(7)
    const long = buildTimesheetView({
      entries,
      openEntries: [],
      technicians: TECHNICIANS,
      range: { from: '2026-08-01', to: '2026-09-30' },
      timeZone: 'UTC',
      now: NOW,
    })
    expect(long.gridDays).toEqual([])
    // The totals are still there.
    expect(long.kpis.totalMinutes).toBeGreaterThan(0)
  })

  it('narrows rows and roster to the selected technician', () => {
    const filtered = buildTimesheetView({
      entries: entries.filter((e) => e.technicianId === 'A'),
      openEntries: [],
      technicians: TECHNICIANS,
      range: WEEK,
      timeZone: 'UTC',
      now: NOW,
      technicianId: 'A',
    })
    expect(filtered.rows.map((r) => r.key)).toEqual(['A'])
    expect(filtered.kpis.roster).toBe(1)
    expect(filtered.kpis.techniciansWithTime).toBe(1)
  })

  it('links a job with no vehicle to its sales page', () => {
    const sale = buildTimesheetView({
      entries: [row({ id: 's', serviceRecord: { ...JOB, vehicleId: null, vehicle: null } })],
      openEntries: [],
      technicians: TECHNICIANS,
      range: WEEK,
      timeZone: 'UTC',
      now: NOW,
    })
    expect(sale.groups[0].entries[0].job.href).toBe('/sales/sr-1')
    expect(sale.groups[0].entries[0].vehicle).toBeNull()
  })
})

describe('timesheet CSV', () => {
  it('has the payroll columns in order', () => {
    expect(CSV_HEADERS).toEqual([
      'Technician',
      'Date',
      'Start',
      'End',
      'Duration',
      'Decimal Hours',
      'Job',
      'Vehicle',
      'Plate',
      'Source',
      'Adjusted By',
      'Note',
    ])
  })

  it('writes one row per entry in workshop time', () => {
    // 08:00–10:30 UTC is 20:00–22:30 in Auckland.
    const [line] = timesheetCsvRows(
      [
        row({
          endedAt: new Date('2026-09-21T10:30:00Z'),
          adjustedByName: 'Mere Manager',
          source: 'manual',
        }),
      ],
      'Pacific/Auckland',
      NOW
    )
    expect(line).toEqual([
      'Aroha',
      '2026-09-21',
      '20:00',
      '22:30',
      '2h 30m',
      2.5,
      'INV-1042 · Brake job',
      '2019 Toyota Hilux',
      'ABC123',
      'Manual',
      'Mere Manager',
      null,
    ])
  })

  it('dates the end of a stretch that crosses midnight, and says when it is still running', () => {
    const rows = timesheetCsvRows(
      [
        row({
          startedAt: new Date('2026-09-22T22:00:00Z'),
          endedAt: new Date('2026-09-23T02:00:00Z'),
        }),
        row({ startedAt: new Date('2026-09-23T11:00:00Z'), endedAt: null }),
      ],
      'UTC',
      NOW
    )
    expect(rows[0][3]).toBe('2026-09-23 02:00')
    expect(rows[0][5]).toBe(4)
    expect(rows[1][3]).toBe('Running')
    expect(rows[1][4]).toBe('1h 00m')
  })

  it('escapes commas, quotes and line breaks', () => {
    const csv = timesheetCsv([row({ note: 'Said "urgent", then\nleft' })], 'UTC', NOW)
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe(CSV_HEADERS.join(','))
    expect(lines).toHaveLength(2)
    expect(lines[1].endsWith('"Said ""urgent"", then\nleft"')).toBe(true)
  })

  it('stops free text becoming a spreadsheet formula', () => {
    expect(csvCell('=HYPERLINK("http://evil","x")')).toBe(`"'=HYPERLINK(""http://evil"",""x"")"`)
    expect(csvCell('+44 123')).toBe("'+44 123")
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)")
    // A number is a number, even a negative one.
    expect(csvCell(-2.5)).toBe('-2.5')
    expect(csvCell(null)).toBe('')
    expect(
      toCsv([
        ['a', 1],
        ['b,c', null],
      ])
    ).toBe('a,1\r\n"b,c",')
  })
})
