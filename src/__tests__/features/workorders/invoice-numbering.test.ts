/**
 * Invoice numbers move forward and are not reused.
 *
 * The counter used to be the trailing digits of the most recently *created*
 * record, plus one. That is not the highest number issued, and the two come
 * apart in ordinary use: `invoiceNumber` is editable, and a workshop that
 * corrects one invoice to a higher number sends the counter walking back over
 * numbers it has already used.
 */
import { describe, expect, it } from 'vitest'
import { nextInvoiceNumber } from '@/features/vehicles/Lib/invoiceNumber'

describe('nextInvoiceNumber', () => {
  it('continues from the highest number issued', () => {
    expect(nextInvoiceNumber(1042, 0)).toBe(1043)
  })

  it('starts at 1001 for a workshop that has issued none and set none', () => {
    expect(nextInvoiceNumber(0, 0)).toBe(1001)
  })

  it('honours a configured starting point', () => {
    expect(nextInvoiceNumber(0, 5000)).toBe(5000)
  })

  it('ignores a starting point the counter has already passed', () => {
    // Otherwise a setting left behind after the first invoice keeps re-issuing
    // the same number for every job that follows.
    expect(nextInvoiceNumber(7000, 5000)).toBe(7001)
  })

  it('uses the starting point while it is still ahead', () => {
    expect(nextInvoiceNumber(4000, 5000)).toBe(5000)
  })

  describe('the case the old counter got wrong', () => {
    // A workshop corrects one invoice to 9000. The next job created must not
    // be issued a number below that, whichever record happens to be newest.
    const highestIssued = 9000

    it('never re-issues a number below the highest', () => {
      expect(nextInvoiceNumber(highestIssued, 0)).toBe(9001)
    })

    it('is unaffected by a low configured start', () => {
      expect(nextInvoiceNumber(highestIssued, 1001)).toBe(9001)
    })
  })
})
