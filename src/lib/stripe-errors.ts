/**
 * Which Stripe failures are safe to show the person who caused them.
 *
 * Not all of them, and not none of them, which is why this exists.
 *
 * Stripe raises everything as an ordinary `Error`, so a route that echoes
 * `error.message` publishes whatever the SDK produced -- including
 * `StripeInvalidRequestError` ("No such price: price_1Qxyz for account
 * acct_1H2j3k"), which names internal identifiers and is meaningless to a
 * customer. Redacting all of it is the obvious correction and it is also wrong:
 * a `StripeCardError` carries "Your card was declined." or "Your card has
 * insufficient funds.", which Stripe writes deliberately for the payer, and
 * replacing that with "Payment failed" strands someone who only needed to be
 * told to use a different card.
 *
 * So the split is by Stripe's own error type. Card errors -- the ones caused by
 * the payment instrument, which the payer can act on -- become an `AppError`
 * and pass through. Everything else stays as it was and gets redacted with a
 * reference by `apiError`.
 *
 * Detection is by the `type` field rather than `instanceof`, so the Stripe SDK
 * is not pulled into modules that have no other reason to load it, and so a
 * card error still reads as one after crossing a serialisation boundary.
 */

import { AppError } from '@/lib/errors'

/** Stripe error types whose `message` is written for the payer to read. */
const SHOWABLE_TYPES = new Set(['StripeCardError'])

type StripeShaped = { type?: unknown; code?: unknown; message?: unknown }

/**
 * Returns an `AppError` when Stripe's own message should be shown, and the
 * original error untouched otherwise.
 *
 *     return apiError(showableStripeError(error), { fallback: 'Upgrade failed' })
 */
export function showableStripeError(error: unknown): unknown {
  if (!(error instanceof Error)) return error

  const shaped = error as unknown as StripeShaped
  if (typeof shaped.type !== 'string' || !SHOWABLE_TYPES.has(shaped.type)) return error
  if (typeof shaped.message !== 'string' || shaped.message.length === 0) return error

  // VALIDATION_ERROR, not INTEGRATION_ERROR: nothing is broken upstream. The
  // payment instrument was refused, and the caller can fix that by using
  // another one, so this answers 400 rather than 502.
  return new AppError('VALIDATION_ERROR', shaped.message, { cause: error })
}
