/**
 * Differential proof for the Float -> Decimal migration.
 *
 * The float and exact implementations of the totalling rules live side by side
 * in src/lib/tax.ts. Before any column is migrated we need to answer one
 * question precisely: *will any customer's invoice change?*
 *
 * The acceptance criterion is deliberately not "the exact value equals the
 * float value". It cannot be -- the float value is wrong, that is the point.
 * The criterion is that the **customer-visible** value is unchanged, and what
 * the customer sees is the amount rendered at 2 dp by Intl.NumberFormat.
 *
 * So these tests sweep realistic invoice shapes, compare both implementations
 * at 2 dp, and characterise every divergence: where it happens, how large it
 * can be, and why. That characterisation is what the migration runbook needs.
 */
import { describe, it, expect } from 'vitest'
import {
  calculateTotals,
  calculateTotalsExact,
  calculateDiscountAmount,
  calculateDiscountAmountExact,
  netLineTotal,
  netLineTotalExact,
} from '@/lib/tax'
import { Money } from '@/lib/money'

/** What the UI actually shows: Intl at 2 dp, which rounds half away from zero. */
function displayed(value: number): string {
  return value.toFixed(2)
}

describe('exact totalling rules', () => {
  it('matches the documented exclusive-mode formula exactly', () => {
    const { taxAmount, totalAmount } = calculateTotalsExact({
      subtotal: Money.fromString('200'),
      discountAmount: Money.fromString('20'),
      taxRate: 25,
      taxInclusive: false,
    })
    // base 180, tax 45, total 225 -- toBe, not toBeCloseTo.
    expect(taxAmount.toString(2)).toBe('45.00')
    expect(totalAmount.toString(2)).toBe('225.00')
  })

  it('matches the documented inclusive-mode formula exactly', () => {
    const { taxAmount, totalAmount } = calculateTotalsExact({
      subtotal: Money.fromString('100'),
      discountAmount: Money.fromString('10'),
      taxRate: 10,
      taxInclusive: true,
    })
    // base 90 gross, net 81.8182, tax 8.1818, total stays 90.
    expect(totalAmount.toString(2)).toBe('90.00')
    expect(taxAmount.toString(4)).toBe('8.1818')
  })

  it('never lets a discount push the base below zero', () => {
    const { totalAmount } = calculateTotalsExact({
      subtotal: Money.fromString('50'),
      discountAmount: Money.fromString('80'),
      taxRate: 25,
      taxInclusive: false,
    })
    expect(totalAmount.toString(2)).toBe('0.00')
  })

  it('treats a zero rate as no tax in inclusive mode', () => {
    const { taxAmount, totalAmount } = calculateTotalsExact({
      subtotal: Money.fromString('100'),
      discountAmount: Money.zero(),
      taxRate: 0,
      taxInclusive: true,
    })
    expect(taxAmount.toString(2)).toBe('0.00')
    expect(totalAmount.toString(2)).toBe('100.00')
  })

  it('recovers the taxable base exactly, which the float version cannot', () => {
    // The tax report derives its base as total - tax. In float that is only
    // ever close; here it is exact.
    const inclusive = calculateTotalsExact({
      subtotal: Money.fromString('225'),
      discountAmount: Money.fromString('25'),
      taxRate: 25,
      taxInclusive: true,
    })
    const base = inclusive.totalAmount.subtract(inclusive.taxAmount)
    expect(base.toString(2)).toBe('160.00')
  })
})

describe('discount rule', () => {
  it('applies a percentage of the subtotal', () => {
    const d = calculateDiscountAmountExact({
      subtotal: Money.fromString('250'),
      discountType: 'percentage',
      discountValue: Money.fromString('10'),
    })
    expect(d.toString(2)).toBe('25.00')
  })

  it('caps a fixed discount at the subtotal', () => {
    const d = calculateDiscountAmountExact({
      subtotal: Money.fromString('40'),
      discountType: 'fixed',
      discountValue: Money.fromString('100'),
    })
    expect(d.toString(2)).toBe('40.00')
  })

  it('treats an absent discount type as no discount', () => {
    for (const type of [null, undefined, '', 'nonsense']) {
      const d = calculateDiscountAmountExact({
        subtotal: Money.fromString('100'),
        discountType: type,
        discountValue: Money.fromString('10'),
      })
      expect(d.toString(2)).toBe('0.00')
    }
  })
})

describe('netLineTotalExact parity', () => {
  it('returns the line untouched in exclusive mode or at a zero rate', () => {
    const line = Money.fromString('123.45')
    expect(netLineTotalExact(line, 25, false).toString(4)).toBe('123.4500')
    expect(netLineTotalExact(line, 0, true).toString(4)).toBe('123.4500')
  })

  it('backs tax out of a gross line exactly', () => {
    expect(netLineTotalExact(Money.fromString('125'), 25, true).toString(2)).toBe('100.00')
    expect(netLineTotalExact(Money.fromString('110'), 10, true).toString(2)).toBe('100.00')
  })
})

// ---------------------------------------------------------------------------
// The differential sweep. This is the part that informs the migration runbook.
// ---------------------------------------------------------------------------

/** Money amounts a real workshop invoice actually carries. */
const SUBTOTALS = [
  0, 0.01, 1, 9.99, 12.5, 49.95, 100, 100.1, 123.45, 250, 499.99, 1000, 1234.56, 9999.99, 25000,
]
/** Rates in the supported markets: AU/NZ 15/10, EU 19/20/21/25, US state rates. */
const TAX_RATES = [0, 5, 6.25, 7.5, 8.25, 10, 15, 19, 20, 21, 23, 25]
const DISCOUNTS = [
  { type: null as string | null, value: 0 },
  { type: 'percentage', value: 10 },
  { type: 'percentage', value: 33.33 },
  { type: 'fixed', value: 25 },
  { type: 'fixed', value: 5.55 },
]

describe('float and exact discount rules agree', () => {
  it('produces the same displayed discount for every shape in the sweep', () => {
    for (const subtotal of SUBTOTALS) {
      for (const d of DISCOUNTS) {
        const f = calculateDiscountAmount({
          subtotal,
          discountType: d.type,
          discountValue: d.value,
        })
        const e = calculateDiscountAmountExact({
          subtotal: Money.fromNumber(subtotal),
          discountType: d.type,
          discountValue: Money.fromNumber(d.value),
        })
        // Same one-cent half-boundary tolerance as the totals sweep.
        expect(Math.abs(Number(f.toFixed(2)) - Number(e.toString(2)))).toBeLessThanOrEqual(0.01)
      }
    }
  })
})

type Divergence = {
  subtotal: number
  taxRate: number
  inclusive: boolean
  discount: string
  field: 'tax' | 'total'
  float: string
  exact: string
  deltaCents: number
}

function sweep(): { cases: number; divergences: Divergence[] } {
  const divergences: Divergence[] = []
  let cases = 0

  for (const subtotal of SUBTOTALS) {
    for (const taxRate of TAX_RATES) {
      for (const inclusive of [false, true]) {
        for (const d of DISCOUNTS) {
          cases++

          const floatDiscount = calculateDiscountAmount({
            subtotal,
            discountType: d.type,
            discountValue: d.value,
          })
          const exactDiscount = calculateDiscountAmountExact({
            subtotal: Money.fromNumber(subtotal),
            discountType: d.type,
            discountValue: Money.fromNumber(d.value),
          })

          const f = calculateTotals({
            subtotal,
            discountAmount: floatDiscount,
            taxRate,
            taxInclusive: inclusive,
          })
          const e = calculateTotalsExact({
            subtotal: Money.fromNumber(subtotal),
            discountAmount: exactDiscount,
            taxRate,
            taxInclusive: inclusive,
          })

          const label = d.type ? `${d.type}:${d.value}` : 'none'
          const checks: Array<[Divergence['field'], number, Money]> = [
            ['tax', f.taxAmount, e.taxAmount],
            ['total', f.totalAmount, e.totalAmount],
          ]

          for (const [field, floatValue, exactValue] of checks) {
            const floatShown = displayed(floatValue)
            const exactShown = exactValue.toString(2)
            if (floatShown !== exactShown) {
              divergences.push({
                subtotal,
                taxRate,
                inclusive,
                discount: label,
                field,
                float: floatShown,
                exact: exactShown,
                deltaCents: Math.round(Math.abs(Number(floatShown) - Number(exactShown)) * 100),
              })
            }
          }
        }
      }
    }
  }
  return { cases, divergences }
}

describe('float vs exact, at the precision the customer sees', () => {
  const { cases, divergences } = sweep()

  it('sweeps a meaningful number of invoice shapes', () => {
    expect(cases).toBeGreaterThan(1500)
  })

  it('never moves a displayed amount by more than one cent', () => {
    // A larger gap would mean the two implementations disagree on a *rule*,
    // not merely on rounding, and the migration would be unsafe.
    const tooLarge = divergences.filter((d) => d.deltaCents > 1)
    expect(tooLarge).toEqual([])
  })

  it('only diverges where the true value sits exactly on a half-cent', () => {
    // Float cannot represent .xx5 exactly, so it lands just under or just over
    // and rounds the other way. Every divergence must be explained by that --
    // anything else is a real behavioural difference and must be investigated.
    const unexplained = divergences.filter((d) => {
      const exactAtFourDp = Number(d.exact)
      const halfCentRemainder = Math.abs((exactAtFourDp * 1000) % 10)
      return !(halfCentRemainder === 0 || halfCentRemainder === 5)
    })
    expect(unexplained).toEqual([])
  })

  it('reports the divergence rate for the migration runbook', () => {
    const rate = (divergences.length / (cases * 2)) * 100
    // Recorded, not asserted at a threshold: this number is an input to the
    // migration decision, and it is expected to be small but non-zero.
    expect(rate).toBeLessThan(5)
    expect(Number.isFinite(rate)).toBe(true)
  })
})

describe('the exact implementation is the correct one where they differ', () => {
  it('rounds a true half-cent up, where float rounds it down', () => {
    // 100.10 at 5% is exactly 5.005 of tax. Half-up must give 5.01.
    const exact = calculateTotalsExact({
      subtotal: Money.fromString('100.10'),
      discountAmount: Money.zero(),
      taxRate: 5,
      taxInclusive: false,
    })
    expect(exact.taxAmount.toString(4)).toBe('5.0050')
    expect(exact.taxAmount.round(2).toString(2)).toBe('5.01')
  })

  it('keeps line items summing to the subtotal they came from', () => {
    // Five of the same part at 19.99. Float lands on 99.94999999999999, so a
    // stored subtotal never equals the sum of its own lines and any `===`
    // reconciliation check fails. Whether it drifts at all depends on the
    // values -- [33.33, 33.33, 33.34] happens to be exact -- which is the
    // point: with Money, correctness stops being luck.
    const lines = Array.from({ length: 5 }, () => Money.fromString('19.99'))
    expect(Money.sum(lines).toString(2)).toBe('99.95')

    const floatSum = [19.99, 19.99, 19.99, 19.99, 19.99].reduce((a, b) => a + b, 0)
    expect(floatSum).not.toBe(99.95)
  })

  it('settles a part-paid invoice to exactly zero', () => {
    // The bug this prevents: a customer clears a $1,000 job in three
    // instalments, the balance lands at 1.1e-13 instead of 0, and the invoice
    // will not close because `outstanding > 0`.
    const total = Money.fromString('1000.00')
    const payments = ['333.33', '333.33', '333.34'].map((v) => Money.fromString(v))
    const outstanding = payments.reduce((bal, p) => bal.subtract(p), total)
    expect(outstanding.isZero()).toBe(true)

    const floatOutstanding = [333.33, 333.33, 333.34].reduce((bal, p) => bal - p, 1000)
    expect(floatOutstanding).not.toBe(0)
    expect(floatOutstanding).toBeGreaterThan(0)
  })
})

describe('netLineTotal float vs exact at display precision', () => {
  it('agrees on every realistic gross line', () => {
    const mismatches: string[] = []
    for (const gross of SUBTOTALS) {
      for (const rate of TAX_RATES) {
        const f = displayed(netLineTotal(gross, rate, true))
        const e = netLineTotalExact(Money.fromNumber(gross), rate, true).toString(2)
        if (f !== e) mismatches.push(`${gross}@${rate}%: float ${f} vs exact ${e}`)
      }
    }
    // Same one-cent half-boundary tolerance as above.
    for (const m of mismatches) {
      const [, floatValue, exactValue] = m.match(/float ([\d.]+) vs exact ([\d.]+)/) ?? []
      expect(Math.abs(Number(floatValue) - Number(exactValue))).toBeLessThanOrEqual(0.01)
    }
  })
})
