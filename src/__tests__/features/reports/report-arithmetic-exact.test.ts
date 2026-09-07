/**
 * The reports compute money exactly, in the one place that computes them.
 *
 * There used to be two. `lib/cron/report-schedules.ts` reimplemented all ten
 * report queries, because the versions in `reportActions.ts` are server
 * actions wrapped in `withAuth` and the cron has no session to give them. So
 * the figures on screen and the figures in the emailed PDF came from different
 * code, and they drifted -- twice that we found:
 *
 *   * `getTaxReport`'s taxable base was converted to Money on screen and left
 *     a float subtraction in the cron.
 *   * The revenue pair drifted the other way. The cron summed `totalCollected`
 *     and `totalPartsCost` exactly while the screen accumulated both with
 *     `+=`, so the same period printed different figures depending on where a
 *     workshop owner read it.
 *
 * The second one survived the first version of this test because the `+=`
 * check only watched six accumulator names and neither of those was among
 * them. The list below is now the accumulators that actually exist.
 *
 * Both call sites now share `features/reports/Lib/reportQueries.ts`, so the
 * drift cannot recur; what these assertions defend is that the shared
 * implementation stays exact, and that a third copy does not grow back in
 * either of the two files that used to hold one.
 *
 * The assertions are on source because the property is "this expression is not
 * used here", and there is no database in this environment to compute against.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { lineTotal } from '@/features/inventory/Lib/partPricing'
import { Money } from '@/lib/money'
import { withoutComments } from '../../helpers/strip-comments'

/** Where the money lives now. */
const SHARED = 'features/reports/Lib/reportQueries.ts'

/**
 * The two files that used to hold a copy each.
 *
 * Still checked, so a fourth implementation cannot quietly appear in the place
 * the last two did.
 */
const FORMER_COPIES = [
  ['features/reports/Actions/reportActions.ts', 'the on-screen report'],
  ['lib/cron/report-schedules.ts', 'the emailed report'],
] as const

const read = (file: string) =>
  withoutComments(readFileSync(join(process.cwd(), 'src', file), 'utf8'))

/**
 * Money accumulators in the report layer.
 *
 * Counts, quantities and labour hours legitimately use `+=` and are not
 * listed. Anything here is a currency amount summed across every record in the
 * period, which is exactly where a float sum compounds.
 */
const MONEY_ACCUMULATORS = [
  'totalRevenue',
  'totalCollected',
  'totalCost',
  'totalValue',
  'totalSellValue',
  'totalSpent',
  'totalAmountDue',
  'totalPartsCost',
  'totalPartsRevenue',
  'totalLaborRevenue',
  'taxCollected',
  'taxableAmount',
  'totalTaxCollected',
  'totalTaxableAmount',
  'partsCost',
  'partsRevenue',
  'laborCost',
  'laborRevenue',
  'revenue',
  'collected',
]

const ACCUMULATE = new RegExp(String.raw`\b(${MONEY_ACCUMULATORS.join('|')})\s*\+=`, 'g')
const FLOAT_TAX_BASE = /Math\.max\(\s*0\s*,\s*\w+\.totalAmount\s*-\s*\w+\.taxAmount/g
const FLOAT_LINE_COST = /\w+\.unitCost\s*\*\s*\w+\.quantity/g

describe('the shared report queries', () => {
  const source = read(SHARED)

  it('is actually where the reports are computed', () => {
    // Without this the three assertions below pass on an empty file, which is
    // how a gate ends up guarding nothing. Two of them already scanned files
    // whose money code had moved out from under them.
    expect(source.length, `${SHARED} is missing or empty`).toBeGreaterThan(5000)
    const queries = source.match(/export async function query\w+Report\(/g) ?? []
    expect(queries.length, 'all ten report queries should live here').toBe(10)
  })

  it('does not subtract tax from a total as floats', () => {
    expect(source.match(FLOAT_TAX_BASE) ?? []).toEqual([])
  })

  it('does not multiply a unit cost by a quantity as floats', () => {
    expect(source.match(FLOAT_LINE_COST) ?? [], 'use lineTotal(quantity, unitCost)').toEqual([])
  })

  it('does not accumulate money with +=', () => {
    expect(
      source.match(ACCUMULATE) ?? [],
      'accumulate into a Money instead: a year of invoices is where this compounds'
    ).toEqual([])
  })
})

describe.each(FORMER_COPIES)('%s', (file, label) => {
  const source = read(file)

  it(`${label} does not grow its own copy of the money arithmetic back`, () => {
    const offenders = [
      ...(source.match(FLOAT_TAX_BASE) ?? []),
      ...(source.match(FLOAT_LINE_COST) ?? []),
      ...(source.match(ACCUMULATE) ?? []),
    ]
    expect(
      offenders,
      `${file} computes money again. It should call reportQueries, which both ` +
        'call sites share so the screen and the emailed PDF cannot disagree.'
    ).toEqual([])
  })
})

describe('why it matters', () => {
  // Every figure below was computed before being asserted. Plausible-looking
  // float examples are very often exact -- 1199.99 - 199.99 is precisely 1000,
  // and 12 x 1000 sums precisely -- so an invented case tends to prove nothing.
  it('a float subtraction of tax from a total is not always exact', () => {
    const total = 100.07
    const tax = 16.68
    expect(total - tax).toBe(83.38999999999999)
    expect(Money.fromNumber(total).subtract(Money.fromNumber(tax)).toString(2)).toBe('83.39')
  })

  it('a float unit cost times quantity is not always exact', () => {
    expect(0.7 * 3).toBe(2.0999999999999996)
    expect(lineTotal(3, 0.7)).toBe(2.1)
  })

  it('accumulating those errors compounds them', () => {
    // Twelve months of the same taxable base, each already inexact.
    const bases = Array.from({ length: 12 }, () => 100.07 - 16.68)
    const floatTotal = bases.reduce((sum, b) => sum + b, 0)
    expect(floatTotal).toBe(1000.6799999999998)
    expect(floatTotal).not.toBe(1000.68)
    expect(Money.sum(bases.map((b) => Money.fromNumber(b))).toString(2)).toBe('1000.68')
  })
})
