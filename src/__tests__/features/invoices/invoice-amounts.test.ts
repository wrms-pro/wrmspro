/**
 * The invoice total and the balance owed on it.
 *
 * This lived twice -- once in the page the customer reads, once in the route
 * that charges their card -- with a comment in each saying it mirrored the
 * other. These tests hold the extracted version to what those two did, and
 * pin the one place they disagreed.
 */
import { describe, expect, it } from 'vitest'
import type { InvoiceAmountsInput } from '@/features/invoices/Lib/invoiceAmounts'
import { calculateInvoiceAmounts, sumPayments } from '@/features/invoices/Lib/invoiceAmounts'

function invoice(over: Partial<InvoiceAmountsInput> = {}): InvoiceAmountsInput {
  return {
    partItems: [],
    laborItems: [],
    payments: [],
    discountType: null,
    discountValue: 0,
    taxRate: 0,
    taxInclusive: false,
    totalAmount: 0,
    cost: 0,
    manuallyPaid: false,
    ...over,
  }
}

describe('calculateInvoiceAmounts', () => {
  it('adds parts and labour into the subtotal', () => {
    const a = calculateInvoiceAmounts(
      invoice({
        partItems: [{ total: 100.07 }, { total: 16.68 }],
        laborItems: [{ total: 50 }],
      })
    )
    expect(a.partsSubtotal.toString(2)).toBe('116.75')
    expect(a.laborSubtotal.toString(2)).toBe('50.00')
    expect(a.storedSubtotal.toString(2)).toBe('166.75')
  })

  it('leaves subtotal - discount + tax exactly equal to the total', () => {
    const a = calculateInvoiceAmounts(
      invoice({
        partItems: [{ total: 1999.99 }],
        discountType: 'percentage',
        discountValue: 12.5,
        taxRate: 7.25,
      })
    )
    const rebuilt = a.storedSubtotal.subtract(a.storedDiscountAmount).add(a.taxAmount)
    expect(rebuilt.equals(a.computedTotal), 'the invoice must add up to its own total').toBe(true)
  })

  describe('which total is shown', () => {
    it('prefers the stored total', () => {
      const a = calculateInvoiceAmounts(
        invoice({ partItems: [{ total: 10 }], totalAmount: 999, cost: 5 })
      )
      expect(a.displayTotal.toString(2)).toBe('999.00')
    })

    it('falls back to the recomputed total when nothing was stored', () => {
      const a = calculateInvoiceAmounts(invoice({ partItems: [{ total: 10 }], cost: 5 }))
      expect(a.displayTotal.toString(2)).toBe('10.00')
    })

    it('falls back to cost when there are no line items either', () => {
      const a = calculateInvoiceAmounts(invoice({ cost: 5 }))
      expect(a.displayTotal.toString(2)).toBe('5.00')
    })
  })

  describe('what is still owed', () => {
    it('reaches exactly zero on instalments that float arithmetic misses', () => {
      // 1.06 + 1.06 + 1997.87 sums to 1999.9899999999998 as doubles, so the
      // invoice keeps a sliver of balance and stays open forever.
      const a = calculateInvoiceAmounts(
        invoice({
          totalAmount: 1999.99,
          payments: [{ amount: 1.06 }, { amount: 1.06 }, { amount: 1997.87 }],
        })
      )
      expect(a.paidFromPayments.toString(2)).toBe('1999.99')
      expect(a.balanceDue.isZero(), 'a settled invoice must owe nothing').toBe(true)
    })

    it('settles in full when marked paid by hand, whatever was recorded', () => {
      const a = calculateInvoiceAmounts(
        invoice({ totalAmount: 500, payments: [{ amount: 20 }], manuallyPaid: true })
      )
      expect(a.balanceDue.isZero()).toBe(true)
      expect(a.paidFromPayments.toString(2), 'the real payments stay visible').toBe('20.00')
    })

    it('reports the remainder on a part-paid invoice', () => {
      const a = calculateInvoiceAmounts(
        invoice({ totalAmount: 100.07, payments: [{ amount: 16.68 }] })
      )
      expect(a.balanceDue.toString(2)).toBe('83.39')
    })
  })

  describe('a discount larger than the invoice', () => {
    // The one place the two originals disagreed. A percentage over 100 is a
    // data error, but the share page used to print a discount bigger than the
    // subtotal beside a total of zero -- an invoice that did not add up. The
    // cap is what the total was always computed from.
    const a = calculateInvoiceAmounts(
      invoice({
        partItems: [{ total: 100 }],
        discountType: 'percentage',
        discountValue: 150,
      })
    )

    it('never discounts past the subtotal', () => {
      expect(a.storedDiscountAmount.toString(2)).toBe('100.00')
    })

    it('bottoms the total out at zero', () => {
      expect(a.computedTotal.isZero()).toBe(true)
    })

    it('still adds up', () => {
      const rebuilt = a.storedSubtotal.subtract(a.storedDiscountAmount).add(a.taxAmount)
      expect(rebuilt.equals(a.computedTotal)).toBe(true)
    })
  })

  it('handles a tax-inclusive invoice without changing what is charged', () => {
    const a = calculateInvoiceAmounts(
      invoice({ partItems: [{ total: 120 }], taxRate: 20, taxInclusive: true })
    )
    expect(a.computedTotal.toString(2), 'inclusive tax is already in the line').toBe('120.00')
    expect(a.taxAmount.toString(2)).toBe('20.00')
  })
})

describe('sumPayments', () => {
  // Shared with both invoice PDF builders, which print the figure a customer
  // reads off their paperwork.
  it('settles exactly on instalments that doubles cannot add up', () => {
    expect(sumPayments([{ amount: 1.06 }, { amount: 1.06 }, { amount: 1997.87 }]).toString(2)).toBe(
      '1999.99'
    )
  })

  it('is zero for an invoice nobody has paid', () => {
    expect(sumPayments([]).isZero()).toBe(true)
  })

  it('rounds to storage precision', () => {
    expect(sumPayments([{ amount: 0.005 }, { amount: 0.005 }]).toString(2)).toBe('0.01')
  })
})
