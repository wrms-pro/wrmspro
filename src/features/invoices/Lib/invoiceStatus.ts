import { AppError } from '@/lib/errors'

/**
 * Invoice lifecycle.
 *
 * `Invoice.status` is a bare `String` column, like every other status in this
 * schema, and until now nothing but the default was ever written to it. This
 * is the vocabulary and the legal moves, in the same shape as
 * `lib/work-order-status.ts`.
 *
 *   draft   raised but not sent. Freely editable, freely deletable.
 *   issued  sent to the customer. The number is now theirs; editing the
 *           document they were sent is not the same as correcting it.
 *   paid    settled. Reached from the payment side, not from the UI.
 *   void    withdrawn. Terminal.
 *
 * ## Why voiding is not deleting
 *
 * An invoice that was raised in error has already consumed a number, and in
 * most jurisdictions that number has to stay accounted for — a gap in an
 * invoice sequence is the first thing an auditor asks about. Deleting the row
 * makes the gap and destroys the evidence of what was withdrawn and why.
 *
 * So voiding keeps the row, keeps the number, records a reason, and stops the
 * document counting as owed. It does not reverse payments: money that actually
 * changed hands is a separate fact, and refunding it is a decision someone
 * makes deliberately rather than a side effect of tidying up a document.
 */
export const INVOICE_STATUSES = ['draft', 'issued', 'paid', 'void'] as const

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number]

export function isInvoiceStatus(value: string): value is InvoiceStatus {
  return (INVOICE_STATUSES as readonly string[]).includes(value)
}

/**
 * Legal moves.
 *
 * `void` is reachable from everywhere except itself, including from `paid`:
 * an invoice can be settled and still turn out to have been wrong, and the
 * refund is a separate act. `paid` is not reachable from `void` — a voided
 * document cannot quietly come back to life by being paid.
 */
const TRANSITIONS: Record<InvoiceStatus, readonly InvoiceStatus[]> = {
  draft: ['issued', 'void'],
  issued: ['paid', 'void'],
  paid: ['void'],
  void: [],
}

export function canTransition(from: InvoiceStatus, to: InvoiceStatus): boolean {
  return TRANSITIONS[from].includes(to)
}

/**
 * @throws AppError when the move is not one this lifecycle allows.
 */
export function assertTransition(from: string, to: InvoiceStatus): void {
  if (!isInvoiceStatus(from)) {
    throw new AppError(
      'VALIDATION_ERROR',
      `"${from}" is not an invoice status. Expected one of: ${INVOICE_STATUSES.join(', ')}.`
    )
  }
  // No `from === to` shortcut. Re-voiding an already-void invoice would
  // overwrite the reason and the actor recorded the first time, which is the
  // one thing this row is for, so the table decides and `void -> void` is not
  // in it.
  if (!canTransition(from, to)) {
    const legal = TRANSITIONS[from]
    throw new AppError(
      'VALIDATION_ERROR',
      `An invoice cannot go from ${from} to ${to}. ` +
        (legal.length
          ? `Legal moves from ${from}: ${legal.join(', ')}.`
          : `${from} is terminal.`)
    )
  }
}

/**
 * A voided invoice is not owed, and is not revenue.
 *
 * ## Why this is a shared rule rather than a where-clause
 *
 * Voiding was added to the `Invoice` model and to the billing list, which
 * grew a badge for it. Nothing that computes money learned about it, and the
 * consequences were all silent:
 *
 *   - `getBillingStats` counted a voided invoice in total revenue and again in
 *     the unpaid count, so a workshop that withdrew a £2,000 invoice still saw
 *     £2,000 of revenue and £2,000 outstanding.
 *   - `queryPastDueInvoicesReport` filtered on the *service record's* status
 *     rather than the invoice's, so a withdrawn invoice past its due date
 *     stayed in "past due" and in the amount due.
 *   - `queryRevenueReport` never joined invoices at all.
 *   - The customer portal showed it as **unpaid** — telling a customer they
 *     owe money on a document the workshop had cancelled.
 *
 * Four places, one rule, and it had drifted before it was ever written down.
 * So it lives here, beside the lifecycle that creates the state, in the two
 * shapes the callers actually need.
 *
 * ## What "not voided" has to mean
 *
 * Records raised before the Invoice split have no invoice row at all, and they
 * are emphatically not voided — a filter of `invoice: { voidedAt: null }`
 * would exclude every one of them and silently halve an established workshop's
 * revenue. Both forms below are written to keep a missing invoice.
 */

/**
 * Prisma `where` fragment: service records whose invoice is absent or live.
 *
 * Spread into an existing where clause. Written as a negation rather than an
 * `OR` so it composes with a caller's own `OR` without either being swallowed
 * — the bug that would otherwise appear the first time someone filtered by
 * customer and by this at once.
 */
export const NOT_VOIDED = {
  NOT: { invoice: { voidedAt: { not: null } } },
} as const

/**
 * The same rule for raw SQL, as a condition on a `service_records sr`.
 *
 * `NOT EXISTS` rather than a LEFT JOIN plus `IS NULL`: the join form silently
 * multiplies rows if the one-to-one ever stops being one, and this is used
 * inside aggregates where that would inflate a total rather than fail.
 */
export const NOT_VOIDED_SQL =
  'NOT EXISTS (SELECT 1 FROM invoices iv WHERE iv."serviceRecordId" = sr.id AND iv."voidedAt" IS NOT NULL)'
