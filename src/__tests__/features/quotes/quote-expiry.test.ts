/**
 * Quote expiry.
 *
 * `Quote.validUntil` was stored, printed on the PDF, shown on the share page —
 * and read by nothing. `respondToQuote` let a customer accept any quote still
 * in `draft` or `sent`, so a link from eight months ago could be accepted at
 * eight-month-old parts prices and last year's labour rate, and the workshop
 * would have a quote marked `accepted` with nothing to say it should not be.
 *
 * Two things get tested here, and the second is the one that would have been
 * got wrong: the boundary. `validUntil` arrives from a date input as midnight,
 * so the obvious `now > validUntil` expires the quote at the first instant of
 * the day it is supposed to be valid *for* — a day early, on a document that
 * commits a business to a price.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/notify', () => ({ notify: vi.fn() }))
vi.mock('@/lib/logger', () => ({
  logger: {
    child: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  },
}))
vi.mock('@/lib/db', () => ({
  db: {
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
    quote: { findFirst: vi.fn(), update: vi.fn() },
  },
}))

import { db } from '@/lib/db'
import { canAcceptQuote, isQuoteExpired } from '@/features/quotes/Lib/quoteExpiry'
import { respondToQuote } from '@/features/quotes/Actions/quoteResponseActions'

const ORG_A = 'org-a'

describe('isQuoteExpired — the boundary', () => {
  const validUntil = new Date('2026-09-05T00:00:00.000Z')

  it('is valid throughout the day it is valid until', () => {
    // The whole point. A date input stores midnight, and "valid until the
    // 5th" plainly includes the 5th.
    expect(isQuoteExpired(validUntil, new Date('2026-09-05T00:00:00.000Z'))).toBe(false)
    expect(isQuoteExpired(validUntil, new Date('2026-09-05T12:00:00.000Z'))).toBe(false)
    expect(isQuoteExpired(validUntil, new Date('2026-09-05T23:59:59.000Z'))).toBe(false)
  })

  it('expires at the first instant of the next day', () => {
    expect(isQuoteExpired(validUntil, new Date('2026-09-06T00:00:00.000Z'))).toBe(true)
  })

  it('is not expired before the day arrives', () => {
    expect(isQuoteExpired(validUntil, new Date('2026-09-01T00:00:00.000Z'))).toBe(false)
  })

  it('never expires without a validUntil', () => {
    // Leaving the field blank has always meant "no expiry". Reading a missing
    // date as expired would close every open quote in every workshop the day
    // this shipped.
    expect(isQuoteExpired(null, new Date('2099-01-01T00:00:00.000Z'))).toBe(false)
    expect(isQuoteExpired(undefined, new Date('2099-01-01T00:00:00.000Z'))).toBe(false)
  })

  it('treats an unparseable date as no expiry rather than as expired', () => {
    expect(isQuoteExpired('not a date', new Date('2099-01-01T00:00:00.000Z'))).toBe(false)
  })

  it('accepts a string, as it arrives from JSON', () => {
    expect(isQuoteExpired('2026-09-05T00:00:00.000Z', new Date('2026-09-06T00:00:00Z'))).toBe(true)
  })
})

describe('canAcceptQuote', () => {
  const future = new Date('2099-01-01T00:00:00.000Z')
  const past = new Date('2020-01-01T00:00:00.000Z')

  it('allows an open quote inside its window', () => {
    expect(canAcceptQuote({ status: 'sent', validUntil: future })).toBe(true)
    expect(canAcceptQuote({ status: 'draft', validUntil: future })).toBe(true)
  })

  it('refuses an expired one', () => {
    expect(canAcceptQuote({ status: 'sent', validUntil: past })).toBe(false)
  })

  it('refuses one that is already answered, expiry aside', () => {
    expect(canAcceptQuote({ status: 'accepted', validUntil: future })).toBe(false)
    expect(canAcceptQuote({ status: 'converted', validUntil: future })).toBe(false)
  })
})

describe('respondToQuote', () => {
  const quoteRow = (validUntil: Date | null) => ({
    id: 'q-1',
    status: 'sent',
    quoteNumber: 'Q-1001',
    title: 'Brakes',
    organizationId: ORG_A,
    validUntil,
    customer: { name: 'Kari' },
  })

  const input = (action: 'accepted' | 'changes_requested') => ({
    organizationId: ORG_A,
    quoteId: 'q-1',
    publicToken: 'tok',
    action,
    message: action === 'changes_requested' ? 'can you do it cheaper' : undefined,
  })

  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
    vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
      fn(db)) as never)
    vi.mocked(db.quote.update).mockResolvedValue({} as never)
  })

  it('refuses to accept an expired quote, and writes nothing', async () => {
    vi.mocked(db.quote.findFirst).mockResolvedValue(
      quoteRow(new Date('2020-01-01T00:00:00.000Z')) as never
    )

    const result = await respondToQuote(input('accepted'))

    expect(result.success).toBe(false)
    expect(result.error).toBe('This quote has expired')
    expect(vi.mocked(db.quote.update)).not.toHaveBeenCalled()
  })

  it('still lets the customer request changes on an expired quote', async () => {
    // A question, not a commitment — and the way the conversation restarts
    // when a quote has gone stale. Refusing it leaves a dead link.
    vi.mocked(db.quote.findFirst).mockResolvedValue(
      quoteRow(new Date('2020-01-01T00:00:00.000Z')) as never
    )

    const result = await respondToQuote(input('changes_requested'))

    expect(result.success).toBe(true)
    expect(vi.mocked(db.quote.update)).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'changes_requested' }) })
    )
  })

  it('accepts a quote inside its window', async () => {
    vi.mocked(db.quote.findFirst).mockResolvedValue(
      quoteRow(new Date('2099-01-01T00:00:00.000Z')) as never
    )

    const result = await respondToQuote(input('accepted'))

    expect(result.success).toBe(true)
    expect(vi.mocked(db.quote.update)).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'accepted' }) })
    )
  })

  it('accepts a quote with no expiry at all', async () => {
    vi.mocked(db.quote.findFirst).mockResolvedValue(quoteRow(null) as never)

    const result = await respondToQuote(input('accepted'))

    expect(result.success).toBe(true)
  })

  it('reads and writes in one transaction, with the workshop declared', async () => {
    vi.mocked(db.quote.findFirst).mockResolvedValue(quoteRow(null) as never)

    await respondToQuote(input('accepted'))

    expect(vi.mocked(db.$transaction)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(db.$executeRaw).mock.calls[0]).toContain(ORG_A)
  })
})
