/**
 * The reports compute money exactly, in both of the places that compute them.
 *
 * `lib/cron/report-schedules.ts` reimplements all ten report queries, because
 * the versions in `reportActions.ts` are server actions wrapped in `withAuth`
 * and the cron has no session to give them. So the figures on screen and the
 * figures in the emailed PDF come from different code.
 *
 * They had already drifted. Phase 1 converted `getTaxReport`'s taxable base to
 * Money -- `Math.max(0, totalAmount - taxAmount)` became
 * `Money.max(zero, ...subtract(...))` -- and left the cron's copy of the same
 * line as a float subtraction. Same period, same records, two different
 * numbers, on a report someone may file.
 *
 * Both also accumulated with `+=` across every record in the range, which is
 * where a float sum actually compounds: one subtraction is a rounding error, a
 * year of them is a discrepancy.
 *
 * These assertions are on source because the property is "this expression is
 * not used here", and the cron's fetch functions are module-private -- reaching
 * them would mean exporting internals purely to observe them.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Money } from '@/lib/money'
import { lineTotal } from '@/features/inventory/Lib/partPricing'

const IMPLEMENTATIONS = [
  ['features/reports/Actions/reportActions.ts', 'the on-screen report'],
  ['lib/cron/report-schedules.ts', 'the emailed report'],
] as const

/**
 * Comments are stripped before matching.
 *
 * The comment written *above* each fix, explaining which float expression it
 * replaced, contains that expression -- so a test grepping raw source fails on
 * its own explanation. This bit once already, in the unpermissioned-actions
 * gate, in the opposite direction: there a comment made a broken gate pass.
 */
const withoutComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*/g, ' ')

describe.each(IMPLEMENTATIONS)('%s', (file, label) => {
  const source = withoutComments(readFileSync(join(process.cwd(), 'src', file), 'utf8'))

  it(`${label} does not subtract tax from a total as floats`, () => {
    const raw = source.match(/Math\.max\(\s*0\s*,\s*\w+\.totalAmount\s*-\s*\w+\.taxAmount/g) ?? []
    expect(
      raw,
      `${file} computes the taxable base as a float subtraction. Use Money, as ` +
        'the other implementation does, or the two reports print different figures.'
    ).toEqual([])
  })

  it(`${label} does not multiply a unit cost by a quantity as floats`, () => {
    const raw = source.match(/\w+\.unitCost\s*\*\s*\w+\.quantity/g) ?? []
    expect(raw, `${file} should use lineTotal(quantity, unitCost)`).toEqual([])
  })

  it(`${label} does not accumulate money with +=`, () => {
    // The compounding case. Matching the money-named accumulators specifically;
    // counts and quantities may legitimately use +=.
    const raw =
      source.match(
        /\b(totalRevenue|totalCost|taxCollected|taxableAmount|totalTaxCollected|totalTaxableAmount)\s*\+=/g
      ) ?? []
    expect(
      raw,
      `${file} accumulates a money total with +=. Collect and sum exactly ` +
        'instead: a year of invoices is where this compounds.'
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
