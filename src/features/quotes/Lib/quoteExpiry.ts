/**
 * When a quote stops being an offer.
 *
 * `Quote.validUntil` has always been stored, printed on the PDF and shown on
 * the share page, and nothing anywhere read it. `respondToQuote` accepted a
 * response on any quote still in `draft` or `sent`, so a customer could open a
 * link from eight months ago and accept it — at eight-month-old parts prices
 * and last year's labour rate — and the workshop would have a quote marked
 * `accepted` with no indication anything was wrong. The date was decoration.
 *
 * ## Computed, not stored
 *
 * There is an `expired` status in the UI's label map, and the obvious
 * implementation is a nightly job that writes it. This does not do that.
 * A stored flag is a second copy of a fact the data already contains, and it
 * is wrong for as long as the job has not run — including the case that
 * matters, where the quote expires at midnight and the customer clicks accept
 * at 00:05. Deriving it at the moment of the decision cannot be stale.
 *
 * ## Valid *until* means through the end of that day
 *
 * `validUntil` comes from a date input, so it arrives as midnight. Comparing
 * `now > validUntil` would expire the quote at the first instant of the day it
 * is supposed to be valid for — a day early, on a commercial document. So the
 * boundary is the end of that calendar day.
 *
 * UTC, because that is the calendar the value was constructed in. A workshop
 * far enough east gets a few hours' grace and one far enough west loses them,
 * which is a real if small wart; the alternative is threading the
 * organisation's timezone into every caller, and it would still be the wrong
 * timezone for a customer reading the quote somewhere else. Recorded rather
 * than hidden.
 */

/** Statuses a customer can still respond to, expiry aside. */
export const OPEN_QUOTE_STATUSES = ['draft', 'sent'] as const

/**
 * True when `now` is past the end of the `validUntil` day.
 *
 * A quote with no `validUntil` never expires — that is what leaving the field
 * blank has always meant, and changing it would silently close every open
 * quote in every workshop.
 */
export function isQuoteExpired(
  validUntil: Date | string | null | undefined,
  now: Date = new Date()
): boolean {
  if (!validUntil) return false

  const until = validUntil instanceof Date ? validUntil : new Date(validUntil)
  if (Number.isNaN(until.getTime())) return false

  const endOfDay = Date.UTC(
    until.getUTCFullYear(),
    until.getUTCMonth(),
    until.getUTCDate(),
    23,
    59,
    59,
    999
  )
  return now.getTime() > endOfDay
}

/**
 * Whether a customer may still accept this quote.
 *
 * Acceptance is the one that binds: it turns an offer into an agreed price.
 * Requesting changes is deliberately *not* gated on expiry — it is a question,
 * not a commitment, and it is how the conversation restarts when a quote has
 * gone stale. Refusing it would leave the customer with a dead link and no way
 * to say "still interested, can you requote?".
 */
export function canAcceptQuote(
  quote: { status: string; validUntil: Date | string | null },
  now: Date = new Date()
): boolean {
  if (!(OPEN_QUOTE_STATUSES as readonly string[]).includes(quote.status)) return false
  return !isQuoteExpired(quote.validUntil, now)
}
