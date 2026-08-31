import { Money } from './money'
import { type DecimalLike, moneyFromColumn } from './money-prisma'

/**
 * Tax calculation for service records and quotes.
 *
 * Two modes are supported, controlled by `taxInclusive`:
 *
 * - Exclusive (default): the per-line prices the user enters are NET (pre-tax).
 *   subtotal is the sum of net line totals. Tax is added on top.
 *     base       = subtotal - discountAmount
 *     taxAmount  = base * taxRate / 100
 *     totalAmount= base + taxAmount
 *
 * - Inclusive: the per-line prices the user enters are GROSS (tax included).
 *   subtotal is the sum of gross line totals. Tax is reverse-calculated out
 *   of the gross. The total equals the gross-after-discount; the tax line is
 *   informational and is NOT added on top.
 *     base       = subtotal - discountAmount   (still gross)
 *     net        = base / (1 + taxRate / 100)
 *     taxAmount  = base - net
 *     totalAmount= base
 *
 * In both modes, `subtotal` and `totalAmount` are stored as-displayed-to-user
 * (net in exclusive mode, gross in inclusive mode), so existing PDFs and DB
 * rows remain consistent.
 */
export function calculateTotals({
  subtotal,
  discountAmount,
  taxRate,
  taxInclusive,
}: {
  subtotal: number
  discountAmount: number
  taxRate: number
  taxInclusive: boolean
}): { taxAmount: number; totalAmount: number } {
  const base = Math.max(0, subtotal - discountAmount)
  if (taxInclusive) {
    if (taxRate <= 0) {
      return { taxAmount: 0, totalAmount: base }
    }
    const net = base / (1 + taxRate / 100)
    const taxAmount = base - net
    return { taxAmount, totalAmount: base }
  }
  const taxAmount = base * (taxRate / 100)
  return { taxAmount, totalAmount: base + taxAmount }
}

/**
 * Convert a single line-item total (gross or net depending on mode) to its
 * net (pre-tax) equivalent. Used by financial reports so parts/labor revenue
 * aggregations are consistent regardless of how the parent record was entered.
 *
 * - Exclusive mode: line totals are already net, return as-is.
 * - Inclusive mode with rate > 0: line totals are gross, divide by (1 + rate/100).
 * - Tax rate of 0: no tax to back out, return as-is.
 */
export function netLineTotal(
  lineTotal: DecimalLike | number,
  taxRate: DecimalLike | number,
  taxInclusive: boolean
): number {
  // Deliberately double arithmetic, and deliberately reading the columns
  // through `Number()`. This is the float implementation kept beside the exact
  // one so the differential test can keep proving what the two disagree about;
  // reproducing the old behaviour requires the old precision. Anything that
  // needs the right answer calls netLineTotalExact.
  const total = Number(lineTotal)
  const rate = Number(taxRate)
  if (!taxInclusive || rate <= 0) return total
  return total / (1 + rate / 100)
}

/**
 * The discount rule in float form -- the calculation currently written inline
 * at roughly nine call sites (both editors, both PDFs, both public share views,
 * the checkout route, addPartToServiceRecord and retotalServiceRecord).
 *
 * Stated here so those call sites can converge on one definition, and so the
 * reconciliation audit measures the same rule the app applies rather than its
 * own copy of it. Retires alongside the other float functions once the exact
 * version is in use everywhere.
 *
 * - `percentage`: a proportion of the subtotal.
 * - `fixed`: a flat amount, capped at the subtotal.
 * - anything else, including null: no discount.
 */
export function calculateDiscountAmount({
  subtotal,
  discountType,
  discountValue,
}: {
  subtotal: number
  discountType: string | null | undefined
  discountValue: number
}): number {
  if (discountType === 'percentage') return subtotal * (discountValue / 100)
  if (discountType === 'fixed') return Math.min(discountValue, subtotal)
  return 0
}

// ---------------------------------------------------------------------------
// Exact (Money) implementations.
//
// These mirror the float functions above rule for rule. They exist because the
// float versions accumulate representation error across line items, tax and
// part-payments -- which is why every assertion against them has to use
// `toBeCloseTo` rather than `toBe`.
//
// During the Float -> Decimal migration both live here side by side, so the
// rules stay in one file and can be diffed against each other. The float
// versions retire once every call site has moved over. See
// __tests__/lib/tax-exactness.test.ts for the differential proof that the two
// agree on every customer-visible value.
// ---------------------------------------------------------------------------

/**
 * The discount rule, stated once.
 *
 * This calculation is currently repeated inline at roughly nine call sites --
 * both editors, both PDFs, both public share views, the checkout route,
 * addPartToServiceRecord and retotalServiceRecord. They agree today, which is
 * exactly why it is worth stating once before anything changes it.
 *
 * - `percentage`: a proportion of the subtotal.
 * - `fixed`: a flat amount, capped at the subtotal so a discount can never
 *   exceed the thing being discounted.
 * - anything else, including null: no discount.
 */
export function calculateDiscountAmountExact({
  subtotal,
  discountType,
  discountValue,
}: {
  subtotal: Money
  discountType: string | null | undefined
  discountValue: Money
}): Money {
  if (discountType === 'percentage') {
    return subtotal.multiply(discountValue.toString()).divide('100')
  }
  if (discountType === 'fixed') {
    return Money.min(discountValue, subtotal)
  }
  return Money.zero()
}

/**
 * Exact counterpart of {@link calculateTotals}.
 *
 * Same two modes, same formulas, same stored-as-displayed convention. The only
 * difference is that the arithmetic is exact, so `totalAmount - taxAmount`
 * returns the taxable base to the cent rather than to within an epsilon.
 *
 * `taxRate` arrives as it is stored -- a `DECIMAL(19,4)` column, so a Prisma
 * `Decimal`. A plain number is still accepted, for form input that has already
 * been through `Number()`. Taking `Number(rate)` at the call site instead would
 * put the rate back through a double, which is the loss this column was
 * converted to remove: 7.1% has no exact binary form, and the error enters at
 * the multiply rather than in the rate itself.
 */
export function calculateTotalsExact({
  subtotal,
  discountAmount,
  taxRate,
  taxInclusive,
}: {
  subtotal: Money
  discountAmount: Money
  taxRate: DecimalLike | number
  taxInclusive: boolean
}): { taxAmount: Money; totalAmount: Money } {
  const base = Money.max(Money.zero(), subtotal.subtract(discountAmount))
  const rate = moneyFromColumn(taxRate)

  if (taxInclusive) {
    if (!rate.isPositive()) {
      return { taxAmount: Money.zero(), totalAmount: base }
    }
    // net = base / (1 + rate/100), rewritten as base * 100 / (100 + rate) so
    // there is a single division rather than a division inside an addition.
    const divisor = Money.fromString('100').add(rate)
    const net = base.multiply('100').divide(divisor.toString())
    return { taxAmount: base.subtract(net), totalAmount: base }
  }

  const taxAmount = base.multiply(rate.toString()).divide('100')
  return { taxAmount, totalAmount: base.add(taxAmount) }
}

/**
 * Totals at currency precision, internally consistent, ready to persist.
 *
 * {@link calculateTotalsExact} keeps full scale-4 precision, which is right for
 * intermediate arithmetic and wrong for storage. Two reasons:
 *
 *   1. A stored 5.005 is still rendered "5.00" by `Intl.NumberFormat`, because
 *      the double nearest 5.005 sits just below it. Keeping the extra digits
 *      therefore does not deliver the corrected cent to the customer -- it just
 *      moves the rounding back to the display layer, where the float bug lives.
 *   2. A printed invoice has to add up. If subtotal, discount and tax are each
 *      rounded independently at render time, the column can disagree with the
 *      total by a cent.
 *
 * So this rounds the components first and then derives the total from the
 * rounded components, which makes `subtotal - discount + tax == total` hold
 * exactly at the precision the customer sees.
 *
 * Two decimal places, because `formatCurrency` renders every currency at two
 * regardless of its actual minor unit. Supporting 3 dp currencies (BHD, JOD,
 * KWD, OMR) and 0 dp ones (JPY, KRW) properly means teaching the formatter
 * about minor units first; until then, storing at 2 dp matches what is shown.
 */
export function calculateStoredTotalsExact({
  subtotal,
  discountAmount,
  taxRate,
  taxInclusive,
}: {
  subtotal: Money
  discountAmount: Money
  taxRate: DecimalLike | number
  taxInclusive: boolean
}): {
  subtotal: Money
  discountAmount: Money
  taxAmount: Money
  totalAmount: Money
} {
  const rate = moneyFromColumn(taxRate)
  const storedSubtotal = subtotal.round(2)
  // Cap after rounding as well, so a fixed discount can never exceed a
  // subtotal that rounding just moved down.
  const storedDiscount = Money.min(discountAmount.round(2), storedSubtotal)
  const base = Money.max(Money.zero(), storedSubtotal.subtract(storedDiscount))

  if (taxInclusive) {
    if (!rate.isPositive()) {
      return {
        subtotal: storedSubtotal,
        discountAmount: storedDiscount,
        taxAmount: Money.zero(),
        totalAmount: base,
      }
    }
    const divisor = Money.fromString('100').add(rate)
    const net = base.multiply('100').divide(divisor.toString()).round(2)
    return {
      subtotal: storedSubtotal,
      discountAmount: storedDiscount,
      // base and net are both at 2 dp, so the tax is too, and net + tax is
      // exactly the gross the customer pays.
      taxAmount: base.subtract(net),
      totalAmount: base,
    }
  }

  const taxAmount = base.multiply(rate.toString()).divide('100').round(2)
  return {
    subtotal: storedSubtotal,
    discountAmount: storedDiscount,
    taxAmount,
    totalAmount: base.add(taxAmount),
  }
}

/** Exact counterpart of {@link netLineTotal}. */
export function netLineTotalExact(
  lineTotal: Money,
  taxRate: DecimalLike | number,
  taxInclusive: boolean
): Money {
  const rate = moneyFromColumn(taxRate)
  if (!taxInclusive || !rate.isPositive()) return lineTotal
  const divisor = Money.fromString('100').add(rate)
  return lineTotal.multiply('100').divide(divisor.toString())
}
