/**
 * Revenue, collected and outstanding, for every payment state a record can be
 * in (tester report issue 17).
 *
 * Revenue is what was billed (the record's effective total); collected is money
 * actually received (its payments, or the full total when marked paid by hand);
 * outstanding is what is still owed, per record, never below zero.
 *
 * Outstanding used to be total revenue minus total collected, in both the
 * billing summary and the revenue report. That let an overpayment on one job
 * cancel another job's debt, and pushed the figure negative when overpayments
 * outweighed what was owed.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  amountOutstanding,
  effectiveTotal,
  sumPayments,
} from '@/features/invoices/Lib/invoiceAmounts'
import { Money } from '@/lib/money'

type Rec = { totalAmount: number; cost: number; manuallyPaid?: boolean; payments: number[] }

/** The same composition the report and the billing summary use. */
function summarise(records: Rec[]) {
  let revenue = Money.zero()
  let collected = Money.zero()
  let outstanding = Money.zero()
  for (const r of records) {
    const total = effectiveTotal(r)
    const paid = r.manuallyPaid ? total : sumPayments(r.payments.map((amount) => ({ amount })))
    revenue = revenue.add(total)
    collected = collected.add(paid)
    outstanding = outstanding.add(amountOutstanding(total, paid))
  }
  return {
    revenue: revenue.toNumber(),
    collected: collected.toNumber(),
    outstanding: outstanding.toNumber(),
  }
}

describe('amountOutstanding', () => {
  const m = (n: number) => Money.fromNumber(n)

  it('is the whole total when nothing is paid', () => {
    expect(amountOutstanding(m(250), m(0)).toNumber()).toBe(250)
  })
  it('is the remainder after a partial payment', () => {
    expect(amountOutstanding(m(250), m(100.1)).toNumber()).toBe(149.9)
  })
  it('is zero when fully paid', () => {
    expect(amountOutstanding(m(250), m(250)).toNumber()).toBe(0)
  })
  it('is zero, not negative, when overpaid', () => {
    expect(amountOutstanding(m(250), m(300)).toNumber()).toBe(0)
  })
  it('is exact in cents', () => {
    expect(amountOutstanding(m(0.3), m(0.1)).toNumber()).toBe(0.2)
  })
})

describe('revenue vs collection', () => {
  it('fully paid: collected equals revenue, nothing outstanding', () => {
    expect(summarise([{ totalAmount: 110, cost: 0, payments: [110] }])).toEqual({
      revenue: 110,
      collected: 110,
      outstanding: 0,
    })
  })

  it('partially paid', () => {
    expect(summarise([{ totalAmount: 110, cost: 0, payments: [40] }])).toEqual({
      revenue: 110,
      collected: 40,
      outstanding: 70,
    })
  })

  it('unpaid', () => {
    expect(summarise([{ totalAmount: 110, cost: 0, payments: [] }])).toEqual({
      revenue: 110,
      collected: 0,
      outstanding: 110,
    })
  })

  it('multiple payments add up exactly', () => {
    expect(summarise([{ totalAmount: 100, cost: 0, payments: [33.33, 33.33, 33.34] }])).toEqual({
      revenue: 100,
      collected: 100,
      outstanding: 0,
    })
  })

  it('marked paid by hand counts the full total as collected', () => {
    expect(summarise([{ totalAmount: 80, cost: 0, manuallyPaid: true, payments: [20] }])).toEqual({
      revenue: 80,
      collected: 80,
      outstanding: 0,
    })
  })

  it('an unpriced job falls back to its cost figure', () => {
    expect(summarise([{ totalAmount: 0, cost: 45, payments: [] }])).toEqual({
      revenue: 45,
      collected: 0,
      outstanding: 45,
    })
  })

  it("an overpayment does not cancel another job's debt", () => {
    const result = summarise([
      { totalAmount: 100, cost: 0, payments: [150] }, // overpaid by 50
      { totalAmount: 200, cost: 0, payments: [] }, // owes 200
    ])
    // Money received is still money received...
    expect(result.collected).toBe(150)
    expect(result.revenue).toBe(300)
    // ...but the unpaid job still owes all of its 200. The old
    // revenue - collected gave 150.
    expect(result.outstanding).toBe(200)
  })

  it('outstanding never goes negative', () => {
    expect(summarise([{ totalAmount: 100, cost: 0, payments: [180] }]).outstanding).toBe(0)
  })
})

describe('the two places that report outstanding', () => {
  const src = (f: string) => readFileSync(join(process.cwd(), 'src', f), 'utf8')

  it('the revenue report sums amountOutstanding per record', () => {
    const report = src('features/reports/Lib/reportQueries.ts')
    expect(report).toMatch(/amountOutstanding\(total, paid\)/)
    expect(report).not.toMatch(/outstanding:\s*totalRevenue\.subtract\(totalCollected\)/)
  })

  it('the billing summary computes it per row in SQL, floored at zero', () => {
    const billing = src('features/billing/Actions/billingActions.ts')
    expect(billing).toMatch(/SUM\(GREATEST\(/)
    expect(billing).not.toMatch(/outstanding:\s*totalRevenue\s*-\s*totalPaid/)
  })

  it('the paid / partial / unpaid filters leave voided invoices out, like the summary', () => {
    const billing = src('features/billing/Actions/billingActions.ts')
    const filters = billing.match(/statusCondition = Prisma\.sql`[^`]*`/g) ?? []
    expect(filters).toHaveLength(3)
    for (const f of filters) expect(f).toContain('voided_at IS NULL')
  })
})
