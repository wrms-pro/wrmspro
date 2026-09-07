/**
 * A recurring invoice's labour line total must be exact.
 *
 * Both places that generate an invoice from a recurring template -- the action
 * and the cron -- computed parts with `lineTotal()`, the exact helper, and
 * labour with `l.hours * l.rate` on the very next line of the same object
 * literal. The Phase 1 conversion caught one and missed the other.
 *
 * `2.3 * 95` is `218.49999999999997` as a double, and that value is *written to
 * the database* on every automated invoice. It renders as 218.50, so nothing
 * looks wrong, but the stored number is not the number, and every later sum
 * inherits it.
 *
 * This is a source-level check because the defect is which expression appears
 * in an object literal deep inside a transaction, and exercising it for real
 * would mean standing up the whole recurring-invoice path against a database.
 * What went wrong was a line of code, so a line of code is what this asserts on.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { lineTotal } from '@/features/inventory/Lib/partPricing'
import { Money } from '@/lib/money'

const GENERATORS = [
  ['features/billing/Actions/recurringInvoiceActions.ts', 'the action'],
  ['lib/cron/recurring-invoices.ts', 'the cron'],
] as const

describe('the float that was being stored', () => {
  it('shows why this matters', () => {
    // Not a hypothetical. 2.3 hours at 95.00 is a plausible job.
    expect(2.3 * 95).toBe(218.49999999999997)
    expect(2.3 * 95).not.toBe(218.5)
  })

  it('is fixed by the helper that was already imported', () => {
    expect(lineTotal(2.3, 95)).toBe(218.5)
  })

  it('handles the other awkward cases the same way', () => {
    expect(lineTotal(1.15, 80)).toBe(92)
    expect(lineTotal(0.25, 133.33)).toBe(33.33)
  })
})

describe.each(GENERATORS)('%s computes labour exactly', (file, label) => {
  const source = readFileSync(join(process.cwd(), 'src', file), 'utf8')

  it(`${label} does not multiply hours by rate directly`, () => {
    const raw = source.match(/total:\s*\w+\.hours\s*\*\s*\w+\.rate/g) ?? []
    expect(
      raw,
      `${file} stores a labour total as a raw float product. Use lineTotal(hours, rate), ` +
        'which the parts line beside it already uses.'
    ).toEqual([])
  })

  it(`${label} uses lineTotal for both parts and labour`, () => {
    // Both, not one. The bug was having exactly one of them.
    const uses = source.match(/lineTotal\(/g) ?? []
    expect(
      uses.length,
      `${file} should call lineTotal for parts and for labour`
    ).toBeGreaterThanOrEqual(2)
  })
})

/**
 * The invoice PDF prints an exact balance.
 *
 * `InvoicePDF.tsx` had its subtotals converted in Phase 1 and these two lines
 * left behind, so the printed balance was a float subtraction and "paid in
 * full" a float comparison -- the same shape as the bug that let a settled
 * invoice accept another one-cent charge at checkout, on a document the
 * customer keeps.
 */
describe('invoice settlement is computed exactly', () => {
  const SITES = [
    ['features/vehicles/Components/invoice-pdf/InvoicePDF.tsx', 'the PDF component'],
    ['features/invoices/Pdf/buildInvoicePdfBuffer.ts', 'the PDF builder'],
    ['app/api/protected/services/[id]/pdf/route.ts', 'the PDF route'],
  ] as const

  it.each(SITES)('%s sums payments with Money', (file) => {
    const source = readFileSync(join(process.cwd(), 'src', file), 'utf8')
    const floatSum = source.match(/reduce\(\s*\(sum[^)]*\)\s*=>\s*sum \+ \w+\.amount/g) ?? []
    expect(floatSum, `${file} still sums payments as floats`).toEqual([])
  })

  it('does not subtract or compare the balance as floats', () => {
    const source = readFileSync(
      join(process.cwd(), 'src/features/vehicles/Components/invoice-pdf/InvoicePDF.tsx'),
      'utf8'
    )
    expect(source).not.toMatch(/displayTotal - paymentSummary\.totalPaid/)
    expect(source).not.toMatch(/paymentSummary\.totalPaid >= displayTotal/)
    expect(source).toContain('greaterThanOrEqual')
  })

  it('shows the arithmetic the fix relies on', () => {
    // A real case, found by search rather than assumed: three instalments
    // settling a 1999.99 invoice.
    const instalments = [1.06, 1.06, 1997.87]
    const total = 1999.99

    const floatPaid = instalments.reduce((sum, p) => sum + p, 0)
    expect(floatPaid).toBe(1999.9899999999998)
    expect(floatPaid).not.toBe(total)

    // What the customer saw: a printed balance of 0.00 that is not zero, on an
    // invoice simultaneously marked not paid in full.
    expect((total - floatPaid).toFixed(2)).toBe('0.00')
    expect(floatPaid >= total).toBe(false)

    // Exact: settled, and known to be settled.
    const paid = Money.sum(instalments.map((p) => Money.fromNumber(p)))
    expect(paid.toString(2)).toBe('1999.99')
    expect(paid.greaterThanOrEqual(Money.fromNumber(total))).toBe(true)
  })
})
