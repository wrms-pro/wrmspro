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

/** The parts of a service record this calculation reads. */
export interface InvoiceAmountsInput {
  partItems: Array<{ total: number }>
  laborItems: Array<{ total: number }>
  payments: Array<{ amount: number }>
  discountType: string | null | undefined
  discountValue: number
  taxRate: number
  taxInclusive?: boolean | null
  totalAmount: number
  cost: number
  manuallyPaid?: boolean | null
}

export interface InvoiceAmounts {
  /** Line-item sums, each rounded for display. */
  partsSubtotal: Money
  laborSubtotal: Money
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
export function sumPayments(payments: Array<{ amount: number }>): Money {
  return Money.sum(payments.map((p) => Money.fromNumber(p.amount))).round(2)
}

export function calculateInvoiceAmounts(record: InvoiceAmountsInput): InvoiceAmounts {
  const partsSubtotal = Money.sum(record.partItems.map((p) => Money.fromNumber(p.total)))
  const laborSubtotal = Money.sum(record.laborItems.map((l) => Money.fromNumber(l.total)))
  const subtotal = partsSubtotal.add(laborSubtotal)

  const discountAmount = calculateDiscountAmountExact({
    subtotal,
    discountType: record.discountType,
    discountValue: Money.fromNumber(record.discountValue),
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
  const displayTotal =
    record.totalAmount > 0
      ? Money.fromNumber(record.totalAmount)
      : stored.totalAmount.isPositive()
        ? stored.totalAmount
        : Money.fromNumber(record.cost)

  const paidFromPayments = sumPayments(record.payments)

  // Marking an invoice paid by hand settles it in full regardless of what was
  // recorded against it, so the balance is zero by construction.
  const totalPaid = record.manuallyPaid ? displayTotal : paidFromPayments

  return {
    partsSubtotal: partsSubtotal.round(2),
    laborSubtotal: laborSubtotal.round(2),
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
