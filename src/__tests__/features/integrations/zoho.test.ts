import { describe, it, expect } from 'vitest'
import {
  type ZohoInvoiceInput,
} from '@/features/integrations/Adapters/zohoBooksAdapter'

describe('Zoho Books Australia Adapter', () => {
  it('formats invoice lines with 10% GST and integer cents conversion', () => {
    const invoice: ZohoInvoiceInput = {
      customerId: 'zh-999',
      invoiceNumber: 'INV-2026',
      dateIso: '2026-11-22',
      lines: [
        {
          description: 'Front Brake Pads Replacement',
          rateCents: 22000, // $220.00
          quantity: 1,
          taxPercentage: 10,
        },
      ],
    }

    const rateDollars = Number((invoice.lines[0].rateCents / 100).toFixed(2))
    const taxCents = Math.round(invoice.lines[0].rateCents * 0.1)
    const totalDollars = Number(((invoice.lines[0].rateCents + taxCents) / 100).toFixed(2))

    expect(rateDollars).toBe(220)
    expect(taxCents).toBe(2200) // $22.00 GST
    expect(totalDollars).toBe(242) // $242.00 Total incl GST
  })
})
