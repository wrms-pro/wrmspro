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
import { withTenant } from '@/lib/tenant-db'
import { Money } from '@/lib/money'
import { type DecimalLike, factorFromColumn, moneyFromColumn } from '@/lib/money-prisma'
import { effectiveTotal } from '@/features/invoices/Lib/invoiceAmounts'
import { lineTotal } from '@/features/inventory/Lib/partPricing'
import { netLineTotal, netLineTotalExact } from '@/lib/tax'
import { type LabourSummary, summariseLabour } from '@/lib/labour-time'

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
      where: { organizationId, startDateTime: { gte: start, lte: end } },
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
        outstanding: totalRevenue.subtract(totalCollected).toNumber(),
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

export async function queryCustomerReport(organizationId: string, start: Date, end: Date) {
  return withTenant(organizationId, async (tx) => {
    const customers = await tx.customer.findMany({
      where: { organizationId },
      select: {
        id: true,
        name: true,
        company: true,
        vehicles: {
          select: {
            serviceRecords: {
              where: { startDateTime: { gte: start, lte: end } },
              select: { totalAmount: true, cost: true },
            },
          },
        },
      },
    })

    const ranked = customers
      .map((c) => {
        // Both copies accumulated this with `+=`. A top-customers table sums
        // every job the customer has ever had, which is where that compounds.
        let totalSpent = Money.zero()
        let serviceCount = 0
        for (const v of c.vehicles) {
          for (const sr of v.serviceRecords) {
            totalSpent = totalSpent.add(effectiveTotal(sr))
            serviceCount++
          }
        }
        return {
          id: c.id,
          name: c.name,
          company: c.company,
          totalSpent: totalSpent.round(2).toNumber(),
          serviceCount,
        }
      })
      .filter((c) => c.serviceCount > 0)
      .sort((a, b) => b.totalSpent - a.totalSpent)

    return {
      totalCustomers: customers.length,
      activeCustomers: ranked.length,
      topCustomers: ranked.slice(0, 20),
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
async function labourByTechnician(organizationId: string, start: Date, end: Date, now: Date) {
  return withTenant(organizationId, async (tx) => {
    const entries = await tx.timeEntry.findMany({
      where: { organizationId, startedAt: { gte: start, lte: end } },
      select: {
        technicianId: true,
        technicianName: true,
        startedAt: true,
        endedAt: true,
        endReason: true,
        billableMinutes: true,
      },
    })

    const byTech = new Map<string, LabourSummary>()
    const grouped = new Map<string, typeof entries>()
    for (const entry of entries) {
      const key = entry.technicianId || `name:${entry.technicianName}`
      const list = grouped.get(key) ?? []
      list.push(entry)
      grouped.set(key, list)
    }
    // One `now` across every technician, so a running clock cannot make two rows
    // of the same report disagree about what time it is.
    for (const [key, list] of grouped) byTech.set(key, summariseLabour(list, now))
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
        techName: key.startsWith('name:') ? key.slice(5) : 'Unassigned',
        jobCount: 0,
        totalRevenue: Money.zero(),
        totalLaborHours: 0,
      }
      void summary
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
      where: { organizationId, startDateTime: { gte: start, lte: end } },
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
    const customers = await tx.customer.findMany({
      where: { organizationId },
      select: {
        id: true,
        name: true,
        company: true,
        vehicles: {
          select: {
            serviceRecords: {
              where: { startDateTime: { gte: start, lte: end } },
              select: { serviceDate: true, startDateTime: true, totalAmount: true, cost: true },
              orderBy: [{ startDateTime: { sort: 'asc', nulls: 'last' } }, { serviceDate: 'asc' }],
            },
          },
        },
      },
    })

    let returningCustomers = 0
    let newCustomers = 0
    const allTimeBetween: number[] = []
    const topReturning: {
      id: string
      name: string
      company: string | null
      visitCount: number
      totalSpent: number
      avgTimeBetweenVisits: number | null
    }[] = []

    for (const c of customers) {
      const visits: { date: Date; amount: number }[] = []
      for (const v of c.vehicles) {
        for (const sr of v.serviceRecords) {
          visits.push({
            date: sr.startDateTime ?? sr.serviceDate,
            amount: effectiveTotal(sr).toNumber(),
          })
        }
      }

      if (visits.length === 0) continue
      visits.sort((a, b) => a.date.getTime() - b.date.getTime())

      if (visits.length === 1) {
        newCustomers += 1
        continue
      }

      returningCustomers += 1
      const gaps: number[] = []
      for (let i = 1; i < visits.length; i++) {
        gaps.push((visits[i].date.getTime() - visits[i - 1].date.getTime()) / MS_PER_DAY)
      }
      const avgGap = gaps.reduce((s, g) => s + g, 0) / gaps.length
      allTimeBetween.push(avgGap)

      topReturning.push({
        id: c.id,
        name: c.name,
        company: c.company,
        visitCount: visits.length,
        totalSpent: sumMoney(visits.map((v) => v.amount)),
        avgTimeBetweenVisits: Math.round(avgGap),
      })
    }

    topReturning.sort((a, b) => b.visitCount - a.visitCount)

    return {
      returningCustomers,
      newCustomers,
      totalActive: returningCustomers + newCustomers,
      avgTimeBetweenVisits:
        allTimeBetween.length > 0
          ? Math.round(allTimeBetween.reduce((s, v) => s + v, 0) / allTimeBetween.length)
          : null,
      topReturning: topReturning.slice(0, 20),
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
      where: { organizationId, invoiceDueDate: { lt: now }, status: { not: 'cancelled' } },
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
      where: { organizationId, startDateTime: { gte: start, lte: end } },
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
