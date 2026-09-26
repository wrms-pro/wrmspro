import { type CsvValue, toCsv } from '@/lib/csv'
import { serviceRecordHref } from '@/lib/service-record'
import {
  type DayKey,
  type DayRange,
  daysBetween,
  dayKeyInZone,
  decimalHours,
  eachDay,
  formatMinutes,
  MAX_GRID_DAYS,
  stretchMinutes,
  summariseTimesheet,
  technicianKey,
  timeOfDayInZone,
} from '@/lib/timesheet-time'

/**
 * Turning time-entry rows into the Timesheets page and its CSV.
 *
 * Pure: the actions query, this shapes. Kept apart so the arithmetic the page
 * shows -- grid, day subtotals, headline figures, CSV durations -- can be
 * tested against fixed entries and a fixed `now`, and so the page and the CSV
 * cannot drift into two different answers for the same week.
 */

export type TimeEntrySource = 'web' | 'app' | 'manual'

export type TimesheetEntryRow = {
  id: string
  startedAt: Date
  endedAt: Date | null
  endReason: string | null
  note: string | null
  source: string
  technicianId: string | null
  technicianName: string | null
  adjustedByName: string | null
  adjustedAt: Date | null
  serviceRecord: {
    id: string
    title: string
    invoiceNumber: string | null
    vehicleId: string | null
    vehicle: { make: string; model: string; year: number; licensePlate: string | null } | null
  } | null
}

export type RosterTechnician = { id: string; name: string; isActive: boolean }

export function sourceOf(value: string): TimeEntrySource {
  return value === 'app' || value === 'manual' ? value : 'web'
}

export const SOURCE_LABELS: Record<TimeEntrySource, string> = {
  web: 'Web',
  app: 'App',
  manual: 'Manual',
}

export function vehicleLabel(
  vehicle: { make: string; model: string; year: number } | null
): string | null {
  if (!vehicle) return null
  return `${vehicle.year} ${vehicle.make} ${vehicle.model}`.trim()
}

export function jobLabel(record: TimesheetEntryRow['serviceRecord']): string {
  if (!record) return 'Deleted job'
  return record.invoiceNumber ? `${record.invoiceNumber} · ${record.title}` : record.title
}

export type TimesheetView = {
  range: DayRange
  timeZone: string
  /** The days the grid has columns for; empty when the range is too long to draw. */
  gridDays: DayKey[]
  rows: Array<{
    key: string
    technicianId: string | null
    name: string
    isActive: boolean
    totalMinutes: number
    days: Record<DayKey, number>
  }>
  dayTotals: Record<DayKey, number>
  kpis: {
    totalMinutes: number
    techniciansWithTime: number
    /** Active technicians in the filter: the "of N" beside the count above. */
    roster: number
    onTheClock: number
    averagePerActiveDay: number | null
    activeDays: number
  }
  groups: Array<{
    day: DayKey
    /** Minutes that fell on this calendar day: the same number as the grid column. */
    totalMinutes: number
    entries: Array<{
      id: string
      technicianId: string | null
      technicianName: string
      startedAt: Date
      endedAt: Date | null
      minutes: number
      /** The stretch runs over midnight, so the grid splits it. */
      crossesMidnight: boolean
      /** It began before the range and is listed on the range's first day. */
      startedBeforeRange: boolean
      source: TimeEntrySource
      adjustedByName: string | null
      adjustedAt: Date | null
      note: string | null
      endReason: string | null
      job: { id: string; label: string; href: string | null }
      vehicle: string | null
      plate: string | null
    }>
  }>
  running: Array<{
    id: string
    technicianName: string
    startedAt: Date
    job: { id: string; label: string; href: string | null }
  }>
}

function jobLink(record: TimesheetEntryRow['serviceRecord']) {
  if (!record) return { id: '', label: jobLabel(null), href: null }
  return {
    id: record.id,
    label: jobLabel(record),
    href: serviceRecordHref({ id: record.id, vehicleId: record.vehicleId }),
  }
}

/**
 * The whole page from one set of rows.
 *
 * `entries` are every stretch overlapping the range (running ones included);
 * `openEntries` are every clock running now, which is what "on the clock"
 * counts -- a clock started last week is still on the clock today, whatever
 * range is being looked at.
 */
export function buildTimesheetView(args: {
  entries: TimesheetEntryRow[]
  openEntries: TimesheetEntryRow[]
  technicians: RosterTechnician[]
  range: DayRange
  timeZone: string
  now: Date
  technicianId?: string
}): TimesheetView {
  const { entries, openEntries, technicians, range, timeZone, now, technicianId } = args
  const summary = summariseTimesheet(entries, range, timeZone, now)

  // Rows: every active technician (a zero row is information -- they did not
  // clock anything), plus anyone else who has time in the range, which covers
  // deactivated technicians and entries whose technician row is gone.
  const inFilter = (id: string | null) => !technicianId || id === technicianId
  const rowsByKey = new Map<string, TimesheetView['rows'][number]>()
  for (const technician of technicians) {
    if (!inFilter(technician.id)) continue
    if (!technician.isActive && !summary.technicianTotals.has(technician.id)) continue
    rowsByKey.set(technician.id, {
      key: technician.id,
      technicianId: technician.id,
      name: technician.name,
      isActive: technician.isActive,
      totalMinutes: 0,
      days: {},
    })
  }
  for (const entry of entries) {
    const key = technicianKey(entry)
    if (rowsByKey.has(key) || !summary.technicianTotals.has(key)) continue
    rowsByKey.set(key, {
      key,
      technicianId: entry.technicianId,
      name: entry.technicianName || 'Former technician',
      isActive: false,
      totalMinutes: 0,
      days: {},
    })
  }
  for (const row of rowsByKey.values()) {
    row.totalMinutes = summary.technicianTotals.get(row.key) ?? 0
    row.days = Object.fromEntries(summary.cells.get(row.key) ?? [])
  }
  const order = new Map(technicians.map((technician, index) => [technician.id, index]))
  const rows = [...rowsByKey.values()].sort(
    (a, b) =>
      (order.get(a.key) ?? Number.MAX_SAFE_INTEGER) -
        (order.get(b.key) ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name)
  )

  // Detail groups: each entry under the day it started, except one that began
  // before the range, which is listed on the range's first day so that it is
  // not filed under a date the page is not showing.
  const groups = new Map<DayKey, TimesheetView['groups'][number]>()
  const groupFor = (day: DayKey) => {
    let group = groups.get(day)
    if (!group) {
      group = { day, totalMinutes: summary.dayTotals.get(day) ?? 0, entries: [] }
      groups.set(day, group)
    }
    return group
  }
  for (const entry of entries) {
    const startDay = dayKeyInZone(entry.startedAt, timeZone)
    const end = entry.endedAt ?? now
    const startedBeforeRange = startDay < range.from
    groupFor(startedBeforeRange ? range.from : startDay).entries.push({
      id: entry.id,
      technicianId: entry.technicianId,
      technicianName: entry.technicianName || 'Former technician',
      startedAt: entry.startedAt,
      endedAt: entry.endedAt,
      minutes: stretchMinutes(entry.startedAt, end),
      crossesMidnight: dayKeyInZone(end, timeZone) !== startDay,
      startedBeforeRange,
      source: sourceOf(entry.source),
      adjustedByName: entry.adjustedByName,
      adjustedAt: entry.adjustedAt,
      note: entry.note,
      endReason: entry.endReason,
      job: jobLink(entry.serviceRecord),
      vehicle: vehicleLabel(entry.serviceRecord?.vehicle ?? null),
      plate: entry.serviceRecord?.vehicle?.licensePlate ?? null,
    })
  }
  // A day reached only by the tail of a night shift still has minutes, and
  // still gets a heading, so the day subtotals add up to the headline total.
  for (const day of summary.dayTotals.keys()) groupFor(day)
  for (const group of groups.values()) {
    group.entries.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
  }

  const activeRoster = technicians.filter((t) => t.isActive && inFilter(t.id)).length

  return {
    range,
    timeZone,
    gridDays:
      daysBetween(range.from, range.to) + 1 <= MAX_GRID_DAYS ? eachDay(range.from, range.to) : [],
    rows,
    dayTotals: Object.fromEntries(summary.dayTotals),
    kpis: {
      totalMinutes: summary.totalMinutes,
      techniciansWithTime: summary.techniciansWithTime,
      roster: activeRoster,
      onTheClock: openEntries.length,
      averagePerActiveDay: summary.averagePerActiveDay,
      activeDays: summary.activeDays,
    },
    groups: [...groups.values()].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0)),
    running: openEntries
      .map((entry) => ({
        id: entry.id,
        technicianName: entry.technicianName || 'Former technician',
        startedAt: entry.startedAt,
        job: jobLink(entry.serviceRecord),
      }))
      .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime()),
  }
}

export const CSV_HEADERS = [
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
] as const

/**
 * One payroll row per entry, in the workshop's time zone.
 *
 * Date is the day the stretch started; End carries its own date when it is a
 * different day, so a night shift reads unambiguously in a spreadsheet. A
 * running clock is measured to `now` and its End says so, rather than leaving
 * a blank that looks like missing data.
 */
export function timesheetCsvRows(
  entries: TimesheetEntryRow[],
  timeZone: string,
  now: Date
): CsvValue[][] {
  return entries.map((entry) => {
    const end = entry.endedAt ?? now
    const startDay = dayKeyInZone(entry.startedAt, timeZone)
    const endDay = dayKeyInZone(end, timeZone)
    const minutes = stretchMinutes(entry.startedAt, end)
    return [
      entry.technicianName || 'Former technician',
      startDay,
      timeOfDayInZone(entry.startedAt, timeZone),
      entry.endedAt
        ? endDay === startDay
          ? timeOfDayInZone(end, timeZone)
          : `${endDay} ${timeOfDayInZone(end, timeZone)}`
        : 'Running',
      formatMinutes(minutes),
      Number(decimalHours(minutes)),
      jobLabel(entry.serviceRecord),
      vehicleLabel(entry.serviceRecord?.vehicle ?? null),
      entry.serviceRecord?.vehicle?.licensePlate ?? null,
      SOURCE_LABELS[sourceOf(entry.source)],
      entry.adjustedByName,
      entry.note,
    ]
  })
}

export function timesheetCsv(entries: TimesheetEntryRow[], timeZone: string, now: Date): string {
  return toCsv([[...CSV_HEADERS], ...timesheetCsvRows(entries, timeZone, now)])
}
