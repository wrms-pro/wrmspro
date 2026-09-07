/**
 * retotalQuote — the server, not the browser, decides what a quote totals.
 *
 * Quote totals used to be whatever the editor posted: subtotal, taxAmount,
 * discountAmount and totalAmount came off the wire and were written straight
 * to the database, never checked against the line items saved in the same
 * request. These tests pin the replacement behaviour.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ db: {} }))

import { retotalQuote } from '@/features/quotes/Lib/retotalQuote'

type QuoteFields = {
  discountType?: string | null
  discountValue?: number
  taxRate?: number
  taxInclusive?: boolean
}

type Line = { total: number; excluded?: boolean }

const ORG = 'org-1'

/** Minimal transaction double: the two reads and the one write. */
function makeTx(quote: QuoteFields, parts: Line[], labor: Line[]) {
  const update = vi.fn().mockImplementation(async (args: unknown) => args)
  return {
    update,
    tx: {
      quote: {
        // retotalQuote scopes its own read, so it uses findFirst with
        // organizationId rather than findUnique by id.
        findFirst: vi.fn().mockResolvedValue({
          discountType: quote.discountType ?? null,
          discountValue: quote.discountValue ?? 0,
          taxRate: quote.taxRate ?? 0,
          taxInclusive: quote.taxInclusive ?? false,
        }),
        update,
      },
      quotePart: {
        findMany: vi.fn().mockResolvedValue(parts.map((p) => ({ ...p, excluded: !!p.excluded }))),
      },
      quoteLabor: {
        findMany: vi.fn().mockResolvedValue(labor.map((l) => ({ ...l, excluded: !!l.excluded }))),
      },
    } as any,
  }
}

async function totalsFor(quote: QuoteFields, parts: Line[], labor: Line[] = []) {
  const { update, tx } = makeTx(quote, parts, labor)
  await retotalQuote('q-1', ORG, tx)
  const written = update.mock.calls[0][0].data as Record<string, string | number>

  // Money reaches a DECIMAL column as an exact decimal string -- '200.0000',
  // not 200 -- because rendering it through a double would put the rounding
  // back at the last step before storage. Read numerically here so the
  // assertions below are about the value rather than its rendering.
  return Object.fromEntries(
    Object.entries(written).map(([field, value]) => [field, Number(value)])
  ) as Record<string, number>
}

describe('retotalQuote', () => {
  it('sums the line items rather than trusting a posted subtotal', async () => {
    const data = await totalsFor({ taxRate: 25 }, [{ total: 100 }, { total: 50 }], [{ total: 50 }])
    expect(data.subtotal).toBe(200)
    expect(data.taxAmount).toBe(50)
    expect(data.totalAmount).toBe(250)
  })

  it('leaves excluded lines out of the subtotal', async () => {
    // Excluded lines are optional extras the customer has not accepted.
    const data = await totalsFor({ taxRate: 0 }, [{ total: 100 }, { total: 999, excluded: true }])
    expect(data.subtotal).toBe(100)
    expect(data.totalAmount).toBe(100)
  })

  it('applies a percentage discount and stores the amount it used', async () => {
    const data = await totalsFor({ taxRate: 0, discountType: 'percentage', discountValue: 10 }, [
      { total: 250 },
    ])
    expect(data.subtotal).toBe(250)
    expect(data.discountAmount).toBe(25)
    expect(data.totalAmount).toBe(225)
  })

  it('caps a fixed discount at the subtotal', async () => {
    const data = await totalsFor({ taxRate: 0, discountType: 'fixed', discountValue: 500 }, [
      { total: 80 },
    ])
    expect(data.discountAmount).toBe(80)
    expect(data.totalAmount).toBe(0)
  })

  it('reverse-calculates tax out of gross lines in inclusive mode', async () => {
    const data = await totalsFor({ taxRate: 25, taxInclusive: true }, [{ total: 250 }])
    expect(data.subtotal).toBe(250)
    expect(data.taxAmount).toBe(50)
    // Inclusive: the total is the gross, tax is informational.
    expect(data.totalAmount).toBe(250)
  })

  it('totals exactly where float arithmetic would drift', async () => {
    // Five parts at 19.99 sum to 99.94999999999999 as floats.
    const data = await totalsFor(
      { taxRate: 0 },
      Array.from({ length: 5 }, () => ({ total: 19.99 }))
    )
    expect(data.subtotal).toBe(99.95)
  })

  it('rounds a true half-cent up, and stores it at currency precision', async () => {
    // 100.10 at 5% is exactly 5.005 of tax. Storing 5.005 would not help: the
    // nearest double sits just below it, so Intl still renders "5.00" and the
    // customer never sees the corrected cent. Totals are therefore rounded to
    // 2 dp on the way in.
    const data = await totalsFor({ taxRate: 5 }, [{ total: 100.1 }])
    expect(data.taxAmount).toBe(5.01)
    expect(data.totalAmount).toBe(105.11)
  })

  it('stores totals that add up at the precision the invoice prints', async () => {
    // subtotal - discount + tax must equal total exactly, or the printed
    // column disagrees with the printed total.
    const data = await totalsFor({ taxRate: 8.25, discountType: 'percentage', discountValue: 10 }, [
      { total: 100.1 },
      { total: 49.95 },
    ])
    expect(data.subtotal - data.discountAmount + data.taxAmount).toBeCloseTo(data.totalAmount, 10)
    for (const v of Object.values(data)) {
      expect(Number(v.toFixed(2))).toBe(v)
    }
  })

  it('does nothing when the quote is gone', async () => {
    const update = vi.fn()
    const tx = {
      quote: { findFirst: vi.fn().mockResolvedValue(null), update },
      quotePart: { findMany: vi.fn() },
      quoteLabor: { findMany: vi.fn() },
    } as any
    await expect(retotalQuote('missing', ORG, tx)).resolves.toBeNull()
    expect(update).not.toHaveBeenCalled()
  })
})
