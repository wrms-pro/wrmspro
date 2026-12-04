/**
 * What an invoice comes to, and what is still owed on it.
 *
 * This calculation used to exist twice, in the customer's share page and in
 * the checkout route that charges their card, and each carried a comment
 * saying it mirrored the other. Two comments asserting agreement is not
 * agreement: change the discount handling in one and the customer is shown a
 * figure the payment endpoint will not accept, or worse, accepts.
 *
 * Everything here is exact. A settled invoice has to reach zero and stay
 * there -- in floats a fully-paid invoice lands near 1e-13, which is greater
 * than zero, so it never reports as paid in full and will still admit another
 * charge.
 */
import { calculateDiscountAmountExact, calculateStoredTotalsExact } from '@/lib/tax'
import { Money } from '@/lib/money'
import { type DecimalLike, moneyFromColumn } from '@/lib/money-prisma'

/** The parts of a service record this calculation reads. */
export interface InvoiceAmountsInput {
  partItems: Array<{ total: DecimalLike | number }>
  laborItems: Array<{ total: DecimalLike | number }>
  payments: Array<{ amount: DecimalLike | number }>
  discountType: string | null | undefined
  discountValue: DecimalLike | number
  taxRate: DecimalLike | number
  taxInclusive?: boolean | null
  totalAmount: DecimalLike | number
  cost: DecimalLike | number
  manuallyPaid?: boolean | null
  shopFeeAmount?: DecimalLike | number | null
}

export interface InvoiceAmounts {
  /** Line-item sums, each rounded for display. */
  partsSubtotal: Money
  laborSubtotal: Money
  /** Shop fee added onto parts + labor, when configured. */
  shopFeeAmount: Money
  /** Unrounded sum of every line, the input to discount and tax. */
  subtotal: Money
  /** The same sum at storage precision. */
  storedSubtotal: Money
  storedDiscountAmount: Money
  taxAmount: Money
  /** The total these line items come to, ignoring what is stored. */
  computedTotal: Money
  /** The figure to show and to charge against. */
  displayTotal: Money
  /** Payments actually recorded, whatever the manuallyPaid flag says. */
  paidFromPayments: Money
  totalPaid: Money
  balanceDue: Money
}

/**
 * What has actually been paid against an invoice, to the cent.
 *
 * `Money.sum`, never `reduce((a, b) => a + b)`: instalments that settle an
 * invoice can land fractionally under the total as doubles -- 1.06 + 1.06 +
 * 1997.87 comes to 1999.9899999999998 -- so a settled invoice prints a balance
 * of 0.00 that is not zero, and never reads as paid in full.
 */
export function sumPayments(payments: Array<{ amount: DecimalLike | number }>): Money {
  return Money.sum(payments.map((p) => moneyFromColumn(p.amount))).round(2)
}

/**
 * What a record actually bills for, from its two total fields alone.
 *
 * A record carries `totalAmount` -- the invoice total, set once the job is
 * priced -- and `cost`, the older single-figure field it grew out of. A job
 * that was never priced has a zero total and its figure lives in `cost`.
 *
 * {@link calculateInvoiceAmounts} applies the fuller rule, which also falls
 * back to the total recomputed from the line items. Use this where only the
 * record's own two fields have been loaded: reports, the calendar, and the
 * PDF builders, all of which used to spell it out inline.
 */
export function effectiveTotal(record: {
  totalAmount: DecimalLike | number
  cost: DecimalLike | number
}): Money {
  const total = moneyFromColumn(record.totalAmount)
  return total.isPositive() ? total : moneyFromColumn(record.cost)
}

/**
 * What one record still owes: its total less what was paid, never below zero.
 *
 * Outstanding is a sum of these per record, not total revenue less total
 * collected. The difference is overpayment: $50 paid over on one invoice is
 * that customer's credit, not a payment against someone else's unpaid job.
 * Subtracting the two totals let it cancel real debt elsewhere, and pushed
 * the figure negative when overpayments outweighed what was owed.
 */
export function amountOutstanding(total: Money, paid: Money): Money {
  const owed = total.subtract(paid)
  return owed.isPositive() ? owed : Money.zero()
}

export function calculateInvoiceAmounts(record: InvoiceAmountsInput): InvoiceAmounts {
  const partsSubtotal = Money.sum(record.partItems.map((p) => moneyFromColumn(p.total)))
  const laborSubtotal = Money.sum(record.laborItems.map((l) => moneyFromColumn(l.total)))
  const shopFeeAmount = record.shopFeeAmount
    ? moneyFromColumn(record.shopFeeAmount).round(2)
    : Money.zero()
  const subtotal = partsSubtotal.add(laborSubtotal).add(shopFeeAmount)

  const discountAmount = calculateDiscountAmountExact({
    subtotal,
    discountType: record.discountType,
    discountValue: moneyFromColumn(record.discountValue),
  })

  const stored = calculateStoredTotalsExact({
    subtotal,
    discountAmount,
    taxRate: record.taxRate,
    taxInclusive: record.taxInclusive ?? false,
  })

  // Prefer what was stored. Fall back to the recomputed total for records
  // written before totals were persisted, and to `cost` for records that
  // never had line items at all.
  const storedTotal = moneyFromColumn(record.totalAmount)
  const displayTotal = storedTotal.isPositive()
    ? storedTotal
    : stored.totalAmount.isPositive()
      ? stored.totalAmount
      : moneyFromColumn(record.cost)

  const paidFromPayments = sumPayments(record.payments)

  // Marking an invoice paid by hand settles it in full regardless of what was
  // recorded against it, so the balance is zero by construction.
  const totalPaid = record.manuallyPaid ? displayTotal : paidFromPayments

  return {
    partsSubtotal: partsSubtotal.round(2),
    laborSubtotal: laborSubtotal.round(2),
    shopFeeAmount,
    subtotal,
    storedSubtotal: stored.subtotal,
    storedDiscountAmount: stored.discountAmount,
    taxAmount: stored.taxAmount,
    computedTotal: stored.totalAmount,
    displayTotal,
    paidFromPayments,
    totalPaid,
    balanceDue: displayTotal.subtract(totalPaid),
  }
}
