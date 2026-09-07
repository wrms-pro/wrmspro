/**
 * Which Stripe failures may be shown to the person who caused them.
 *
 * Both blanket answers are wrong. Echoing everything publishes
 * "No such price: price_1Qxyz for account acct_1H2j3k". Redacting everything
 * turns "Your card was declined." into "Payment failed", stranding someone who
 * only needed to be told to use a different card.
 */
import { describe, expect, it } from 'vitest'
import { AppError } from '@/lib/errors'
import { showableStripeError } from '@/lib/stripe-errors'

const stripeError = (type: string, message: string, extra: Record<string, unknown> = {}) =>
  Object.assign(new Error(message), { type, ...extra })

describe('showableStripeError', () => {
  it('converts a card error into an AppError that will be shown', () => {
    const declined = stripeError('StripeCardError', 'Your card was declined.', {
      code: 'card_declined',
    })
    const result = showableStripeError(declined)

    expect(result).toBeInstanceOf(AppError)
    expect((result as AppError).message).toBe('Your card was declined.')
  })

  it('classifies a decline as the caller’s problem, not the upstream’s', () => {
    // VALIDATION_ERROR answers 400. INTEGRATION_ERROR would answer 502 and
    // claim Stripe is broken, which it is not -- the card was refused.
    const result = showableStripeError(stripeError('StripeCardError', 'Insufficient funds'))
    expect((result as AppError).code).toBe('VALIDATION_ERROR')
  })

  it('keeps the original error as the cause, so the log still has it', () => {
    const original = stripeError('StripeCardError', 'Expired card')
    expect((showableStripeError(original) as AppError).cause).toBe(original)
  })

  describe('everything else is returned untouched, for redaction downstream', () => {
    it.each([
      ['StripeInvalidRequestError', 'No such price: price_1Qxyz for account acct_1H2j3k'],
      ['StripeAuthenticationError', 'Invalid API Key provided: sk_live_***'],
      ['StripeAPIError', 'An unexpected error occurred'],
      ['StripeConnectionError', 'Network communication with Stripe failed'],
      ['StripeRateLimitError', 'Too many requests'],
    ])('%s', (type, message) => {
      const error = stripeError(type, message)
      expect(showableStripeError(error)).toBe(error)
    })
  })

  describe('things that are not recognisable card errors', () => {
    it('leaves a plain Error alone', () => {
      const plain = new Error('something broke')
      expect(showableStripeError(plain)).toBe(plain)
    })

    it('leaves a non-Error alone', () => {
      expect(showableStripeError('a thrown string')).toBe('a thrown string')
      expect(showableStripeError(undefined)).toBeUndefined()
      expect(showableStripeError(null)).toBeNull()
    })

    it('does not trust a non-string type field', () => {
      const odd = Object.assign(new Error('x'), { type: { toString: () => 'StripeCardError' } })
      expect(showableStripeError(odd)).toBe(odd)
    })

    it('does not show an empty message', () => {
      // Showing "" tells the payer nothing; the fallback wording is better.
      const empty = stripeError('StripeCardError', '')
      expect(showableStripeError(empty)).toBe(empty)
    })
  })

  it('does not treat a lookalike type as a card error', () => {
    const lookalike = stripeError('StripeCardErrorX', 'pretend')
    expect(showableStripeError(lookalike)).toBe(lookalike)
  })
})
