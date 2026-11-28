/**
 * The report queries, computed once.
 *
 * Every one of these existed twice: as a server action in
 * `features/reports/Actions/reportActions.ts` for the screen, and again as a
 * module-private `fetch*` in `lib/cron/report-schedules.ts` for the emailed
 * PDF, because the cron has no session and cannot call a `withAuth` action.
 *
 * The two had drifted more than once. Phase 1 converted `getTaxReport`'s
 * taxable base to Money and left the cron's copy a float subtraction. The
 * revenue pair then diverged the other way: the cron summed `totalCollected`
 * and `totalPartsCost` exactly while the screen accumulated both with `+=`, so
 * the same period could print different figures depending on where a workshop
 * owner read it.
 *
 * These take an `organizationId` rather than deriving one. The action wrappers
 * keep the permission check; the cron passes the schedule's organisation. The
 * tenant filter stays on every query either way.
 *
 * Money is accumulated as `Money`, never with `+=`. A single rounding error is
 * a cent; a year of invoices is a discrepancy someone has to explain.
 */
import { Prisma } from '@prisma/client'
import { withTenant } from '@/lib/tenant-db'
import { Money } from '@/lib/money'
import { type DecimalLike, factorFromColumn, moneyFromColumn } from '@/lib/money-prisma'
import { amountOutstanding, effectiveTotal } from '@/features/invoices/Lib/invoiceAmounts'
import { NOT_VOIDED } from '@/features/invoices/Lib/invoiceStatus'
import { lineTotal } from '@/features/inventory/Lib/partPricing'
import { netLineTotal, netLineTotalExact } from '@/lib/tax'
import {
  type LabourSummary,
  summariseLabour,
  type Utilisation,
  utilisationOf,
} from '@/lib/labour-time'

/** Sum a list of stored money values exactly, at storage precision. */
export function sumMoney(values: Array<DecimalLike | number>): number {
  return Money.sum(values.map((v) => moneyFromColumn(v)))
    .round(2)
    .toNumber()
}

/** Sum line totals, netted of tax where the record is tax-inclusive. */
export function sumNetLines(
  lines: { total: DecimalLike | number }[],
  taxRate: DecimalLike | number,
  taxInclusive: boolean
): number {
  return Money.sum(
    lines.map((l) => netLineTotalExact(moneyFromColumn(l.total), taxRate, taxInclusive))
  )
    .round(2)
    .toNumber()
}

type MonthBucket = {
  revenue: Money
  collected: Money
  count: number
  partsCost: Money
  partsRevenue: Money
  laborRevenue: Money
}

function emptyMonth(): MonthBucket {
  return {
    revenue: Money.zero(),
    collected: Money.zero(),
    count: 0,
    partsCost: Money.zero(),
    partsRevenue: Money.zero(),
    laborRevenue: Money.zero(),
  }
}

export async function queryRevenueReport(organizationId: string, start: Date, end: Date) {
  return withTenant(organizationId, async (tx) => {
    const records = await tx.serviceRecord.findMany({
      // Cancelled jobs and withdrawn invoices are neither revenue nor outstanding (ADR-039).
      where: {
        organizationId,
        startDateTime: { gte: start, lte: end },
        status: { not: 'cancelled' },
        ...NOT_VOIDED,
      },
      select: {
        serviceDate: true,
        startDateTime: true,
        totalAmount: true,
        cost: true,
        type: true,
        taxRate: true,
        taxInclusive: true,
        manuallyPaid: true,
        payments: { select: { amount: true } },
        partItems: { select: { unitCost: true, quantity: true, total: true } },
        laborItems: { select: { total: true } },
      },
      orderBy: [{ startDateTime: { sort: 'asc', nulls: 'last' } }, { serviceDate: 'asc' }],
    })

    // `revenue` is the gross customer-facing total, what was charged.
    // `partsRevenue` and `laborRevenue` are net of tax so they stay comparable
    // with `partsCost`, which is always net, for the profit figures.
    const monthly: Record<string, MonthBucket> = {}
    const byType: Record<string, { revenue: Money; count: number }> = {}

    let totalRevenue = Money.zero()
    let totalCollected = Money.zero()
    let totalOutstanding = Money.zero()
    let totalCount = 0
    let totalPartsCost = Money.zero()
    let totalPartsRevenue = Money.zero()
    let totalLaborRevenue = Money.zero()

    for (const r of records) {
      const total = effectiveTotal(r)
      const paid = r.manuallyPaid
        ? total
        : Money.sum(r.payments.map((p) => moneyFromColumn(p.amount))).round(2)
      const partsCost = Money.sum(
        r.partItems.map((p) => moneyFromColumn(p.unitCost).multiply(factorFromColumn(p.quantity)))
      ).round(2)
      const partsRevenue = moneyFromColumn(sumNetLines(r.partItems, r.taxRate, r.taxInclusive))
      const laborRevenue = moneyFromColumn(sumNetLines(r.laborItems, r.taxRate, r.taxInclusive))

      const date = r.startDateTime ?? r.serviceDate
      const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
      const bucket = (monthly[month] ??= emptyMonth())
      bucket.revenue = bucket.revenue.add(total)
      bucket.collected = bucket.collected.add(paid)
      bucket.count += 1
      bucket.partsCost = bucket.partsCost.add(partsCost)
      bucket.partsRevenue = bucket.partsRevenue.add(partsRevenue)
      bucket.laborRevenue = bucket.laborRevenue.add(laborRevenue)

      totalRevenue = totalRevenue.add(total)
      totalCollected = totalCollected.add(paid)
      totalOutstanding = totalOutstanding.add(amountOutstanding(total, paid))
      totalCount += 1
      totalPartsCost = totalPartsCost.add(partsCost)
      totalPartsRevenue = totalPartsRevenue.add(partsRevenue)
      totalLaborRevenue = totalLaborRevenue.add(laborRevenue)

      const typeBucket = (byType[r.type] ??= { revenue: Money.zero(), count: 0 })
      typeBucket.revenue = typeBucket.revenue.add(total)
      typeBucket.count += 1
    }

    const netProfit = (parts: Money, cost: Money, labor: Money) =>
      parts.subtract(cost).add(labor).toNumber()

    return {
      monthly: Object.entries(monthly).map(([month, d]) => ({
        month,
        revenue: d.revenue.toNumber(),
        collected: d.collected.toNumber(),
        count: d.count,
        partsCost: d.partsCost.toNumber(),
        partsRevenue: d.partsRevenue.toNumber(),
        laborRevenue: d.laborRevenue.toNumber(),
        partsNetProfit: d.partsRevenue.subtract(d.partsCost).toNumber(),
        netProfit: netProfit(d.partsRevenue, d.partsCost, d.laborRevenue),
      })),
      byType: Object.entries(byType).map(([type, d]) => ({
        type,
        revenue: d.revenue.toNumber(),
        count: d.count,
      })),
      summary: {
        totalRevenue: totalRevenue.toNumber(),
        totalCollected: totalCollected.toNumber(),
        // Per record, so an overpayment cannot offset another job's debt.
        outstanding: totalOutstanding.toNumber(),
        totalCount,
        totalPartsCost: totalPartsCost.toNumber(),
        totalPartsRevenue: totalPartsRevenue.toNumber(),
        totalPartsNetProfit: totalPartsRevenue.subtract(totalPartsCost).toNumber(),
        totalLaborRevenue: totalLaborRevenue.toNumber(),
        netProfit: netProfit(totalPartsRevenue, totalPartsCost, totalLaborRevenue),
      },
    }
  })
}

export async function queryServiceReport(organizationId: string, start: Date, end: Date) {
  return withTenant(organizationId, async (tx) => {
    const records = await tx.serviceRecord.findMany({
      where: { organizationId, startDateTime: { gte: start, lte: end } },
      select: { type: true, status: true },
    })

    const byStatus: Record<string, number> = {}
    const byType: Record<string, number> = {}
    for (const r of records) {
      byStatus[r.status] = (byStatus[r.status] || 0) + 1
      byType[r.type] = (byType[r.type] || 0) + 1
    }

    return {
      totalServices: records.length,
      byStatus: Object.entries(byStatus).map(([status, count]) => ({ status, count })),
      byType: Object.entries(byType).map(([type, count]) => ({ type, count })),
    }
  })
}

/**
 * How many rows a "top N" report returns. Twenty is what the screen shows.
 */
const TOP_N = 20

/**
 * `effectiveTotal` as SQL: the stored total, or the cost when no total was
 * ever set. Written once so the report and the billing history agree — this
 * is the same expression `getBillingHistory` uses.
 */
const EFFECTIVE_TOTAL = Prisma.sql`CASE WHEN sr."totalAmount" > 0 THEN sr."totalAmount" ELSE sr.cost END`

export async function queryCustomerReport(organizationId: string, start: Date, end: Date) {
  return withTenant(organizationId, async (tx) => {
    // Aggregated in Postgres rather than in memory.
    //
    // This read every customer, every one of their vehicles, and every service
    // record in the window, then summed in JS to show twenty rows. At a
    // thousand customers that is the whole history of the workshop crossing
    // the wire so that 20 names can be printed, on a page anyone can refresh.
    //
    // The join goes customer -> vehicle -> record, which is what the JS walk
    // did. It is not what `getBillingHistory` does: that attributes a record
    // by COALESCE(sr."customerId", v."customerId"), so a counter sale with no
    // vehicle counts there and not here. Preserved rather than corrected,
    // because changing it changes every workshop's reported figures and that
    // is a decision, not a refactor. Recorded in the report's own tests.
    const rows = await tx.$queryRaw<
      {
        id: string
        name: string
        company: string | null
        service_count: number
        total_spent: Prisma.Decimal
        active_count: number
      }[]
    >(Prisma.sql`
      SELECT
        c.id,
        c.name,
        c.company,
        COUNT(sr.id)::int                    AS service_count,
        COALESCE(SUM(${EFFECTIVE_TOTAL}), 0) AS total_spent,
        -- Counted before LIMIT applies, so this is every active customer and
        -- not merely the ones that fit on the page.
        COUNT(*) OVER ()::int                AS active_count
      FROM customers c
      JOIN vehicles v        ON v."customerId" = c.id
      JOIN service_records sr ON sr."vehicleId" = v.id
        AND sr."startDateTime" >= ${start}
        AND sr."startDateTime" <= ${end}
      WHERE c."organizationId" = ${organizationId}
      GROUP BY c.id, c.name, c.company
      ORDER BY total_spent DESC
      LIMIT ${TOP_N}
    `)

    const totalCustomers = await tx.customer.count({ where: { organizationId } })

    return {
      totalCustomers,
      activeCustomers: rows[0]?.active_count ?? 0,
      topCustomers: rows.map((r) => ({
        id: r.id,
        name: r.name,
        company: r.company,
        // Through Money on the way out: SUM of a DECIMAL column arrives as a
        // Decimal, and Number() on it is the one place this whole file has
        // been careful to avoid.
        totalSpent: moneyFromColumn(r.total_spent).round(2).toNumber(),
        serviceCount: r.service_count,
      })),
    }
  })
}

/**
 * What each technician's clock says, for the same window as the job figures.
 *
 * Read separately from the jobs rather than through them: a technician can be
 * clocked on to a job that started outside the window, and time on a job
 * someone else is credited with is still their time. Keyed the same way as the
 * job side so the two merge.
 *
 * Entries are filtered on `startedAt`, matching how the rest of this report
 * treats `startDateTime`. An entry straddling the boundary counts in the window
 * it began in, which is one of the two defensible answers and the one already
 * in use here.
 */
type TechnicianLabour = LabourSummary & {
  utilisation: Utilisation
  /**
   * Who this is, for the rows that exist only because someone clocked time.
   *
   * Carried through because the caller had no other source for it and was
   * writing "Unassigned" instead -- so a technician who spent the week helping
   * on other people's cars appeared nameless, and two of them collapsed into
   * one indistinguishable row. The name is on every entry already.
   */
  technicianName: string | null
  /** Distinct jobs this technician clocked time on in the window. */
  jobsClocked: number
}

async function labourByTechnician(organizationId: string, start: Date, end: Date, now: Date) {
  return withTenant(organizationId, async (tx) => {
    const entries = await tx.timeEntry.findMany({
      where: { organizationId, startedAt: { gte: start, lte: end } },
      select: {
        technicianId: true,
        technicianName: true,
        serviceRecordId: true,
        startedAt: true,
        endedAt: true,
        endReason: true,
        billableMinutes: true,
      },
    })

    // Capacity comes off the technician row rather than a constant. It has been
    // editable per technician since the work board was built -- a part-timer is
    // not a 480-minute day -- and reading the default instead would report them
    // as permanently half idle.
    const technicians = await tx.technician.findMany({
      where: { organizationId },
      select: { id: true, dailyCapacity: true },
    })
    const capacityById = new Map(technicians.map((t) => [t.id, t.dailyCapacity]))

    const byTech = new Map<string, TechnicianLabour>()
    const grouped = new Map<string, typeof entries>()
    for (const entry of entries) {
      const key = entry.technicianId || `name:${entry.technicianName}`
      const list = grouped.get(key) ?? []
      list.push(entry)
      grouped.set(key, list)
    }
    // One `now` across every technician, so a running clock cannot make two rows
    // of the same report disagree about what time it is.
    for (const [key, list] of grouped) {
      // A legacy row keyed on a free-text name has no technician to read a
      // capacity from, so its utilisation is null rather than measured against
      // a guess.
      const capacity = capacityById.get(list[0].technicianId ?? '') ?? 0
      byTech.set(key, {
        ...summariseLabour(list, now),
        utilisation: utilisationOf(list, capacity, now),
        technicianName: list[0].technicianName,
        jobsClocked: new Set(list.map((entry) => entry.serviceRecordId)).size,
      })
    }
    return byTech
  })
}

export async function queryTechnicianReport(organizationId: string, start: Date, end: Date) {
  return withTenant(organizationId, async (tx) => {
    const records = await tx.serviceRecord.findMany({
      where: {
        organizationId,
        startDateTime: { gte: start, lte: end },
        OR: [{ technicianId: { not: null } }, { techName: { not: null } }],
      },
      select: {
        techName: true,
        technicianId: true,
        technician: { select: { name: true } },
        totalAmount: true,
        cost: true,
        laborItems: { select: { hours: true } },
      },
    })

    // Keyed on technicianId, falling back to the free-text name on legacy rows.
    const byTech: Record<
      string,
      { techName: string; jobCount: number; totalRevenue: Money; totalLaborHours: number }
    > = {}

    for (const r of records) {
      const key = r.technicianId || `name:${r.techName}`
      const displayName = r.technician?.name || r.techName || 'Unassigned'
      const bucket = (byTech[key] ??= {
        techName: displayName,
        jobCount: 0,
        totalRevenue: Money.zero(),
        totalLaborHours: 0,
      })
      bucket.jobCount += 1
      bucket.totalRevenue = bucket.totalRevenue.add(effectiveTotal(r))
      // Hours are not money.
      bucket.totalLaborHours += r.laborItems.reduce((s, l) => s + Number(l.hours), 0)
    }

    const now = new Date()
    const labour = await labourByTechnician(organizationId, start, end, now)

    // A technician can have clocked time in the window without owning a job in
    // it -- helping on someone else's car is the ordinary case. Dropping them
    // would hide exactly the hours the clock exists to surface.
    for (const [key, summary] of labour) {
      if (byTech[key]) continue
      byTech[key] = {
        // The denormalised name off the entries, which is there precisely so a
        // time entry still reads correctly. 'Unassigned' is the last resort for
        // an entry that never had one, not the answer for everybody who clocked
        // time without owning a job in the window.
        techName: summary.technicianName || (key.startsWith('name:') ? key.slice(5) : 'Unassigned'),
        jobCount: 0,
        totalRevenue: Money.zero(),
        totalLaborHours: 0,
      }
    }

    const technicians = Object.entries(byTech)
      .map(([key, d]) => {
        const totalRevenue = d.totalRevenue.round(2).toNumber()
        const clocked = labour.get(key)
        return {
          techName: d.techName,
          jobCount: d.jobCount,
          totalRevenue,
          avgRevenue: d.jobCount > 0 ? totalRevenue / d.jobCount : 0,
          /** What went on the invoices: ServiceLabor.hours. */
          totalLaborHours: d.totalLaborHours,
          avgHours: d.jobCount > 0 ? d.totalLaborHours / d.jobCount : 0,
          /**
           * What the clock recorded. Null, not zero, when nothing was clocked --
           * "we did not measure" and "it took no time" are different answers, and
           * showing 0.0 for the first is how a report starts lying.
           */
          workedHours: clocked ? round2(clocked.workedMinutes / 60) : null,
          /** Of that, time waiting on parts or on the customer's approval. */
          blockedHours: clocked ? round2(clocked.blockedMinutes / 60) : null,
          hasRunningClock: clocked?.isRunning ?? false,
          /**
           * Clocked time against this technician's own daily capacity, over
           * the days they actually clocked on. Null when there is nothing to
           * divide by -- a legacy row with no technician to read a capacity
           * from, or a capacity of zero. See `utilisationOf`.
           */
          utilisationPercent: clocked?.utilisation.percent ?? null,
          /** The denominator, so a reader can see what the percentage is of. */
          daysWorked: clocked?.utilisation.daysWorked ?? null,
          efficiencyPercent: efficiencyOf(d.totalLaborHours, clocked?.workedMinutes ?? null),
          jobsClocked: clocked?.jobsClocked ?? null,
        }
      })
      .sort((a, b) => b.totalRevenue - a.totalRevenue)

    return {
      technicians,
      totalJobs: records.length,
      totalRevenue: sumMoney(technicians.map((t) => t.totalRevenue)),
      /** Null when no clock was used in the window, for the same reason as above. */
      totalWorkedHours:
        labour.size > 0
          ? round2([...labour.values()].reduce((sum, l) => sum + l.workedMinutes, 0) / 60)
          : null,
      totalBlockedHours:
        labour.size > 0
          ? round2([...labour.values()].reduce((sum, l) => sum + l.blockedMinutes, 0) / 60)
          : null,
    }
  })
}

/**
 * Billed hours over clocked hours, as a whole percentage: how much of the time
 * on the clock reached an invoice. Over 100 means jobs were billed at more than
 * they took, which book times often do on purpose.
 *
 * Null when nothing was clocked -- there is nothing to divide by, and "not
 * measured" must not print as 0% any more than it prints as 0.0 hours.
 */
export function efficiencyOf(billedHours: number, clockedMinutes: number | null): number | null {
  if (clockedMinutes === null || clockedMinutes <= 0) return null
  return Math.round(((billedHours * 60) / clockedMinutes) * 100)
}

/** Hours to 2 dp. Minutes are integers; the division is what needs rounding. */
function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export async function queryPartsUsageReport(organizationId: string, start: Date, end: Date) {
  return withTenant(organizationId, async (tx) => {
    const parts = await tx.servicePart.findMany({
      where: { serviceRecord: { organizationId, startDateTime: { gte: start, lte: end } } },
      select: {
        name: true,
        partNumber: true,
        quantity: true,
        total: true,
        unitCost: true,
        serviceRecord: { select: { taxRate: true, taxInclusive: true } },
      },
    })

    // Net (pre-tax) line totals, so revenue and profit stay comparable across
    // inclusive- and exclusive-tax records.
    const partWithNet = parts.map((p) => ({
      ...p,
      netTotal: netLineTotal(p.total, p.serviceRecord.taxRate, p.serviceRecord.taxInclusive),
      cost: lineTotal(p.quantity, p.unitCost),
    }))

    const byPart: Record<
      string,
      {
        name: string
        partNumber: string | null
        usageCount: number
        totalQuantity: number
        totalRevenue: Money
        totalCost: Money
      }
    > = {}

    for (const p of partWithNet) {
      const key = p.name.toLowerCase()
      const bucket = (byPart[key] ??= {
        name: p.name,
        partNumber: p.partNumber,
        usageCount: 0,
        totalQuantity: 0,
        totalRevenue: Money.zero(),
        totalCost: Money.zero(),
      })
      bucket.usageCount += 1
      bucket.totalQuantity += Number(p.quantity)
      bucket.totalRevenue = bucket.totalRevenue.add(moneyFromColumn(p.netTotal))
      bucket.totalCost = bucket.totalCost.add(moneyFromColumn(p.cost))
      if (p.partNumber && !bucket.partNumber) bucket.partNumber = p.partNumber
    }

    const result = Object.values(byPart)
      .map((d) => ({
        name: d.name,
        partNumber: d.partNumber,
        usageCount: d.usageCount,
        totalQuantity: d.totalQuantity,
        totalRevenue: d.totalRevenue.round(2).toNumber(),
        totalCost: d.totalCost.round(2).toNumber(),
        netProfit: d.totalRevenue.subtract(d.totalCost).round(2).toNumber(),
      }))
      .sort((a, b) => b.usageCount - a.usageCount)
      .slice(0, 20)

    // Per-line `lineTotal`, so the grand total is the sum of the rows above it.
    // The on-screen version multiplied unrounded and rounded once at the end,
    // which could leave the summary disagreeing with its own table.
    const totalPartsRevenue = Money.sum(partWithNet.map((p) => moneyFromColumn(p.netTotal)))
    const totalPartsCost = Money.sum(partWithNet.map((p) => moneyFromColumn(p.cost)))

    return {
      parts: result,
      totalPartsRevenue: totalPartsRevenue.round(2).toNumber(),
      totalPartsCost: totalPartsCost.round(2).toNumber(),
      totalPartsNetProfit: totalPartsRevenue.subtract(totalPartsCost).round(2).toNumber(),
      totalPartsUsed: parts.reduce((s, p) => s + Number(p.quantity), 0),
    }
  })
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export async function queryJobAnalyticsReport(organizationId: string, start: Date, end: Date) {
  return withTenant(organizationId, async (tx) => {
    const records = await tx.serviceRecord.findMany({
      where: {
        organizationId,
        startDateTime: { gte: start, lte: end },
        status: { not: 'cancelled' },
      },
      select: {
        id: true,
        type: true,
        totalAmount: true,
        cost: true,
        serviceDate: true,
        startDateTime: true,
        laborItems: { select: { hours: true } },
      },
    })

    const byType: Record<
      string,
      { count: number; totalValue: Money; totalHours: number; entries: any[] }
    > = {}
    const dayCount = [0, 0, 0, 0, 0, 0, 0]
    const monthly: Record<string, { count: number; revenue: Money }> = {}
    let totalValue = Money.zero()

    const recordTypes = new Map<string, string>()

    for (const r of records) {
      recordTypes.set(r.id, r.type)
      const value = effectiveTotal(r)
      totalValue = totalValue.add(value)

      const typeBucket = (byType[r.type] ??= {
        count: 0,
        totalValue: Money.zero(),
        totalHours: 0,
        entries: [],
      })
      typeBucket.count += 1
      typeBucket.totalValue = typeBucket.totalValue.add(value)
      typeBucket.totalHours += r.laborItems.reduce((s, l) => s + Number(l.hours), 0)

      const date = r.startDateTime ?? r.serviceDate
      dayCount[date.getDay()] += 1
      const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
      const monthBucket = (monthly[month] ??= { count: 0, revenue: Money.zero() })
      monthBucket.count += 1
      monthBucket.revenue = monthBucket.revenue.add(value)
    }

    const timeEntries =
      records.length > 0
        ? await tx.timeEntry.findMany({
            where: { serviceRecordId: { in: records.map((r) => r.id) } },
            select: {
              serviceRecordId: true,
              startedAt: true,
              endedAt: true,
              endReason: true,
              billableMinutes: true,
            },
          })
        : []

    for (const entry of timeEntries) {
      const type = recordTypes.get(entry.serviceRecordId)
      if (type && byType[type]) {
        byType[type].entries.push(entry)
      }
    }

    const now = new Date()

    return {
      // An average is a statistic rather than a money value, and is rounded
      // where it is rendered.
      avgJobValue: records.length > 0 ? totalValue.toNumber() / records.length : 0,
      totalJobs: records.length,
      topServiceTypes: Object.entries(byType)
        .map(([type, d]) => {
          const summary = d.entries.length > 0 ? summariseLabour(d.entries, now) : null
          return {
            type,
            count: d.count,
            avgValue: d.count > 0 ? d.totalValue.toNumber() / d.count : 0,
            avgHours: d.count > 0 ? d.totalHours / d.count : 0,
            avgWorkedHours:
              summary && d.count > 0 ? round2(summary.workedMinutes / 60 / d.count) : null,
            avgBlockedHours:
              summary && d.count > 0 ? round2(summary.blockedMinutes / 60 / d.count) : null,
            hasRunningClock: summary?.isRunning ?? false,
          }
        })
        .sort((a, b) => b.count - a.count)
        .slice(0, 10),
      dayOfWeek: DAY_NAMES.map((day, i) => ({ day, count: dayCount[i] })),
      monthlyTrend: Object.entries(monthly)
        .map(([month, d]) => ({ month, count: d.count, revenue: d.revenue.round(2).toNumber() }))
        .sort((a, b) => a.month.localeCompare(b.month)),
    }
  })
}

const MS_PER_DAY = 1000 * 60 * 60 * 24

export async function queryCustomerRetentionReport(organizationId: string, start: Date, end: Date) {
  return withTenant(organizationId, async (tx) => {
    // The same move as the customer report, with one extra step Postgres does
    // far better than JS: the gap between consecutive visits. `LAG` over each
    // customer's visits in date order gives it directly, where the JS version
    // built an array per customer, sorted it, and walked it pairwise.
    //
    // The join goes customer -> vehicle -> record, matching what the JS walk
    // did and what `queryCustomerReport` does. See the note there.
    const rows = await tx.$queryRaw<
      {
        id: string
        name: string
        company: string | null
        visit_count: number
        total_spent: Prisma.Decimal
        avg_gap_days: number | null
      }[]
    >(Prisma.sql`
      WITH visits AS (
        SELECT
          c.id AS customer_id,
          c.name,
          c.company,
          COALESCE(sr."startDateTime", sr."serviceDate") AS visit_at,
          ${EFFECTIVE_TOTAL} AS amount
        FROM customers c
        JOIN vehicles v         ON v."customerId" = c.id
        JOIN service_records sr ON sr."vehicleId" = v.id
          AND sr."startDateTime" >= ${start}
          AND sr."startDateTime" <= ${end}
        WHERE c."organizationId" = ${organizationId}
      ),
      gapped AS (
        SELECT
          customer_id, name, company, amount,
          -- Days since this customer's previous visit. NULL on their first,
          -- which is what makes AVG below the average of the gaps rather than
          -- of the visits.
          EXTRACT(EPOCH FROM (
            visit_at - LAG(visit_at) OVER (PARTITION BY customer_id ORDER BY visit_at)
          )) / 86400 AS gap_days
        FROM visits
      )
      SELECT
        customer_id AS id,
        name,
        company,
        COUNT(*)::int      AS visit_count,
        SUM(amount)        AS total_spent,
        AVG(gap_days)::float8 AS avg_gap_days
      FROM gapped
      GROUP BY customer_id, name, company
      ORDER BY visit_count DESC
    `)

    let returningCustomers = 0
    let newCustomers = 0
    const allGaps: number[] = []

    // Kept in JS: these are counts over at most a few thousand grouped rows,
    // and expressing them in SQL would mean a second pass over the same CTE
    // for figures that cost nothing here.
    for (const row of rows) {
      if (row.visit_count === 1) {
        newCustomers += 1
        continue
      }
      returningCustomers += 1
      if (row.avg_gap_days !== null) allGaps.push(row.avg_gap_days)
    }

    return {
      returningCustomers,
      newCustomers,
      totalActive: returningCustomers + newCustomers,
      avgTimeBetweenVisits:
        allGaps.length > 0
          ? Math.round(allGaps.reduce((sum, gap) => sum + gap, 0) / allGaps.length)
          : null,
      topReturning: rows
        .filter((row) => row.visit_count > 1)
        .slice(0, TOP_N)
        .map((row) => ({
          id: row.id,
          name: row.name,
          company: row.company,
          visitCount: row.visit_count,
          totalSpent: moneyFromColumn(row.total_spent).round(2).toNumber(),
          avgTimeBetweenVisits: row.avg_gap_days === null ? null : Math.round(row.avg_gap_days),
        })),
    }
  })
}

export async function queryInventoryReport(organizationId: string) {
  return withTenant(organizationId, async (tx) => {
    const parts = await tx.inventoryPart.findMany({
      where: { organizationId, isArchived: false },
      // `unit` is selected because the on-screen report shows it against each
      // low-stock row. The emailed copy did not select it, so the same table
      // arrived without units.
      select: {
        id: true,
        name: true,
        partNumber: true,
        quantity: true,
        unit: true,
        unitCost: true,
        sellPrice: true,
        minQuantity: true,
      },
      orderBy: { name: 'asc' },
    })

    let totalValue = Money.zero()
    let totalSellValue = Money.zero()
    let totalItems = 0
    const lowStock: typeof parts = []

    for (const p of parts) {
      // Per-line rounding, the same rule the parts report uses, so the stock
      // value is the sum of its own rows.
      totalValue = totalValue.add(moneyFromColumn(lineTotal(p.quantity, p.unitCost || 0)))
      totalSellValue = totalSellValue.add(
        moneyFromColumn(
          lineTotal(p.quantity, Number(p.sellPrice) > 0 ? p.sellPrice : p.unitCost || 0)
        )
      )
      totalItems += Number(p.quantity)
      if (p.minQuantity && p.quantity <= p.minQuantity) lowStock.push(p)
    }

    return {
      totalParts: parts.length,
      totalItems,
      totalValue: totalValue.round(2).toNumber(),
      totalSellValue: totalSellValue.round(2).toNumber(),
      lowStock,
    }
  })
}

export async function queryPastDueInvoicesReport(organizationId: string, now = new Date()) {
  const records = await withTenant(organizationId, (tx) =>
    tx.serviceRecord.findMany({
      // `status` here is the SERVICE RECORD's, which says nothing about
      // whether the invoice was withdrawn -- so a voided invoice past its due
      // date stayed in "past due" and in the amount owed.
      where: {
        organizationId,
        invoiceDueDate: { lt: now },
        status: { not: 'cancelled' },
        ...NOT_VOIDED,
      },
      select: {
        id: true,
        invoiceNumber: true,
        invoiceDueDate: true,
        totalAmount: true,
        cost: true,
        manuallyPaid: true,
        payments: { select: { amount: true } },
        customer: { select: { name: true, company: true } },
        vehicle: {
          select: {
            year: true,
            make: true,
            model: true,
            customer: { select: { name: true, company: true } },
          },
        },
      },
      orderBy: { invoiceDueDate: 'asc' },
    })
  )

  const invoices: {
    id: string
    invoiceNumber: string | null
    customerName: string
    customerCompany: string | null
    vehicleInfo: string
    totalAmount: number
    amountPaid: number
    amountDue: number
    dueDate: string
    daysPastDue: number
  }[] = []

  let totalAmountDue = Money.zero()
  let over30 = 0
  let over60 = 0
  let over90 = 0

  for (const r of records) {
    const total = effectiveTotal(r)
    const paid = r.manuallyPaid
      ? total
      : Money.sum(r.payments.map((p) => moneyFromColumn(p.amount))).round(2)
    // Exact, so a fully-settled invoice reaches zero rather than a residue of
    // ~1e-13, which is greater than zero and never leaves the aging report.
    const amountDue = total.subtract(paid)
    if (!amountDue.isPositive()) continue

    const dueDate = r.invoiceDueDate as Date
    const daysPastDue = Math.floor((now.getTime() - dueDate.getTime()) / MS_PER_DAY)
    const vehicleParts = r.vehicle
      ? [r.vehicle.year, r.vehicle.make, r.vehicle.model].filter(Boolean)
      : []
    const invoiceCustomer = r.customer ?? r.vehicle?.customer

    invoices.push({
      id: r.id,
      invoiceNumber: r.invoiceNumber,
      customerName: invoiceCustomer?.name ?? 'Unknown',
      customerCompany: invoiceCustomer?.company ?? null,
      vehicleInfo: vehicleParts.length > 0 ? vehicleParts.join(' ') : 'N/A',
      totalAmount: total.toNumber(),
      amountPaid: paid.toNumber(),
      amountDue: amountDue.toNumber(),
      dueDate: dueDate.toISOString().split('T')[0],
      daysPastDue,
    })

    totalAmountDue = totalAmountDue.add(amountDue)
    if (daysPastDue > 30) over30++
    if (daysPastDue > 60) over60++
    if (daysPastDue > 90) over90++
  }

  return {
    invoices,
    summary: {
      totalPastDue: invoices.length,
      totalAmountDue: totalAmountDue.round(2).toNumber(),
      totalInvoices: invoices.length,
      over30,
      over60,
      over90,
    },
  }
}

export async function queryTaxReport(organizationId: string, start: Date, end: Date) {
  return withTenant(organizationId, async (tx) => {
    const records = await tx.serviceRecord.findMany({
      // Withdrawn invoices are excluded, and this is the report where it
      // matters most: these figures are what gets filed.
      where: { organizationId, startDateTime: { gte: start, lte: end }, ...NOT_VOIDED },
      select: {
        serviceDate: true,
        startDateTime: true,
        subtotal: true,
        taxRate: true,
        taxAmount: true,
        taxInclusive: true,
        totalAmount: true,
      },
      orderBy: [{ startDateTime: { sort: 'asc', nulls: 'last' } }, { serviceDate: 'asc' }],
    })

    const monthly: Record<
      string,
      { taxCollected: Money; invoiceCount: number; taxableAmount: Money }
    > = {}
    const byRate: Record<number, { taxCollected: Money; invoiceCount: number }> = {}
    let totalTaxCollected = Money.zero()
    let totalTaxableAmount = Money.zero()
    let totalInvoices = 0

    for (const r of records) {
      if (!moneyFromColumn(r.taxAmount).isPositive()) continue

      const date = r.startDateTime ?? r.serviceDate
      const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
      const tax = moneyFromColumn(r.taxAmount)
      // Net taxable base, valid in both tax modes.
      const taxableBase = Money.max(Money.zero(), moneyFromColumn(r.totalAmount).subtract(tax))

      const monthBucket = (monthly[month] ??= {
        taxCollected: Money.zero(),
        invoiceCount: 0,
        taxableAmount: Money.zero(),
      })
      monthBucket.taxCollected = monthBucket.taxCollected.add(tax)
      monthBucket.taxableAmount = monthBucket.taxableAmount.add(taxableBase)
      monthBucket.invoiceCount += 1

      const rateBucket = (byRate[Number(r.taxRate)] ??= {
        taxCollected: Money.zero(),
        invoiceCount: 0,
      })
      rateBucket.taxCollected = rateBucket.taxCollected.add(tax)
      rateBucket.invoiceCount += 1

      totalTaxCollected = totalTaxCollected.add(tax)
      totalTaxableAmount = totalTaxableAmount.add(taxableBase)
      totalInvoices += 1
    }

    return {
      monthly: Object.entries(monthly).map(([month, d]) => ({
        month,
        taxCollected: d.taxCollected.round(2).toNumber(),
        invoiceCount: d.invoiceCount,
        taxableAmount: d.taxableAmount.round(2).toNumber(),
      })),
      byRate: Object.entries(byRate).map(([rate, d]) => ({
        taxRate: Number(rate),
        taxCollected: d.taxCollected.round(2).toNumber(),
        invoiceCount: d.invoiceCount,
      })),
      summary: {
        totalTaxCollected: totalTaxCollected.round(2).toNumber(),
        totalTaxableAmount: totalTaxableAmount.round(2).toNumber(),
        totalInvoices,
      },
    }
  })
}
