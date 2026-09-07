/**
 * Differential proof for the report aggregates that moved into SQL.
 *
 * `queryCustomerReport` and `queryCustomerRetentionReport` used to read every
 * customer, every vehicle and every service record in the window and sum them
 * in JavaScript. They now aggregate in Postgres. That is a large behavioural
 * surface to change on a codebase with no database to test against — the SQL
 * is only reviewable, not runnable, on the machine it was written on.
 *
 * So this re-implements the old JavaScript walk, runs it and the new SQL
 * against the same seeded database, and fails on any disagreement. It is the
 * same technique the money migration used: the refactor is proved equivalent
 * on real rows rather than argued to be.
 *
 * Run:  npm run verify:reports        (needs DATABASE_URL)
 *
 * It reports rather than asserting silence: a run that compared nothing looks
 * exactly like a run that agreed, so it prints what it examined and exits
 * non-zero if that was nothing.
 */

// The app's client, not a new one: the same pool and adapter settings the
// queries under test run with, and the same one `withTenant` opens against.
import { db } from '../src/lib/db'
import { Money } from '../src/lib/money'
import { moneyFromColumn } from '../src/lib/money-prisma'
import {
  queryCustomerReport,
  queryCustomerRetentionReport,
} from '../src/features/reports/Lib/reportQueries'

const MS_PER_DAY = 1000 * 60 * 60 * 24
const TOP_N = 20

let failures = 0
let comparisons = 0

function compare(what: string, expected: unknown, actual: unknown): void {
  comparisons++
  const a = JSON.stringify(expected)
  const b = JSON.stringify(actual)
  if (a === b) return
  failures++
  console.error(`\n[report-aggregates] ${what} disagrees`)
  console.error(`  javascript: ${a}`)
  console.error(`  sql:        ${b}`)
}

/** The record shape both implementations reduce over. */
type Visit = { date: Date; amount: Money }

/**
 * The old walk, verbatim in behaviour.
 *
 * Deliberately not shared with the production code: a reference implementation
 * that imports the thing it is checking proves nothing.
 */
async function customersTheOldWay(organizationId: string, start: Date, end: Date) {
  const customers = await db.customer.findMany({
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
      let totalSpent = Money.zero()
      let serviceCount = 0
      for (const v of c.vehicles) {
        for (const sr of v.serviceRecords) {
          const total = moneyFromColumn(sr.totalAmount)
          totalSpent = totalSpent.add(total.isPositive() ? total : moneyFromColumn(sr.cost))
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
    topCustomers: ranked.slice(0, TOP_N),
  }
}

async function retentionTheOldWay(organizationId: string, start: Date, end: Date) {
  const customers = await db.customer.findMany({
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
    const visits: Visit[] = []
    for (const v of c.vehicles) {
      for (const sr of v.serviceRecords) {
        const total = moneyFromColumn(sr.totalAmount)
        visits.push({
          date: sr.startDateTime ?? sr.serviceDate,
          amount: total.isPositive() ? total : moneyFromColumn(sr.cost),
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
      totalSpent: Money.sum(visits.map((v) => v.amount)).round(2).toNumber(),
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
    topReturning: topReturning.slice(0, TOP_N),
  }
}

/**
 * Ordering is not part of what these reports promise beyond the sort key, and
 * two customers with identical totals may come back in either order. Compared
 * on a stable key so a tie does not read as a disagreement.
 */
function byId<T extends { id: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

async function main() {
  const organizations = await db.organization.findMany({ select: { id: true, name: true } })
  if (organizations.length === 0) {
    console.error('No organisations in this database. Seed it first.')
    process.exit(1)
  }

  // Windows chosen to exercise the boundaries as well as the bulk: everything,
  // a year, and a month that may well be empty.
  const now = new Date()
  const windows: { label: string; start: Date; end: Date }[] = [
    { label: 'all time', start: new Date('1970-01-01'), end: new Date('2999-12-31') },
    { label: 'this year', start: new Date(now.getFullYear(), 0, 1), end: now },
    { label: 'this month', start: new Date(now.getFullYear(), now.getMonth(), 1), end: now },
  ]

  for (const org of organizations) {
    for (const window of windows) {
      const where = `${org.name} / ${window.label}`

      const oldCustomers = await customersTheOldWay(org.id, window.start, window.end)
      const newCustomers = await queryCustomerReport(org.id, window.start, window.end)
      compare(`customer report totals (${where})`, {
        totalCustomers: oldCustomers.totalCustomers,
        activeCustomers: oldCustomers.activeCustomers,
      }, {
        totalCustomers: newCustomers.totalCustomers,
        activeCustomers: newCustomers.activeCustomers,
      })
      compare(
        `customer report top ${TOP_N} (${where})`,
        byId(oldCustomers.topCustomers),
        byId(newCustomers.topCustomers)
      )

      const oldRetention = await retentionTheOldWay(org.id, window.start, window.end)
      const newRetention = await queryCustomerRetentionReport(org.id, window.start, window.end)
      compare(`retention totals (${where})`, {
        returningCustomers: oldRetention.returningCustomers,
        newCustomers: oldRetention.newCustomers,
        totalActive: oldRetention.totalActive,
        avgTimeBetweenVisits: oldRetention.avgTimeBetweenVisits,
      }, {
        returningCustomers: newRetention.returningCustomers,
        newCustomers: newRetention.newCustomers,
        totalActive: newRetention.totalActive,
        avgTimeBetweenVisits: newRetention.avgTimeBetweenVisits,
      })
      compare(
        `retention top ${TOP_N} (${where})`,
        byId(oldRetention.topReturning),
        byId(newRetention.topReturning)
      )
    }
  }

  console.log(
    `Report aggregates: ${comparisons} comparison(s) across ` +
      `${organizations.length} organisation(s) and ${windows.length} window(s).`
  )

  if (comparisons === 0) {
    console.error('Nothing was compared, so nothing was proved.')
    process.exit(1)
  }
  if (failures > 0) {
    console.error(`\n${failures} disagreement(s). The SQL does not match the walk it replaced.`)
    process.exit(1)
  }
  console.log('The SQL agrees with the JavaScript it replaced.')
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
