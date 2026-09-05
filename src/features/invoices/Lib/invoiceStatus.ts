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
