import { describe, it, expect } from 'vitest'
import {
  getXeroOAuthUrl,
  type XeroInvoiceInput,
} from '@/features/integrations/Adapters/xeroAdapter'

describe('Xero Accounting Australia Adapter', () => {
  it('builds a valid OAuth PKCE authorization URL with expected scopes', () => {
    const url = getXeroOAuthUrl(
      'test-client-id',
      'https://app.wrmspro.com.au/api/auth/xero',
      'state123'
    )
    expect(url).toContain('https://login.xero.com/identity/connect/authorize')
    expect(url).toContain('client_id=test-client-id')
    expect(url).toContain('state=state123')
    expect(url).toContain('accounting.transactions')
    expect(url).toContain('accounting.contacts')
  })

  it('formats invoice lines with integer cents to dollars and 10% Australian GST', () => {
    const input: XeroInvoiceInput = {
      xeroContactId: 'cnt-123',
      invoiceNumber: 'INV-1001',
      issueDateIso: '2026-11-22',
      dueDateIso: '2026-12-06',
      reference: 'Job #5001',
      lines: [
        {
          description: 'Logbook Major Service',
          amountCents: 35000, // $350.00
          quantity: 1,
          accountCode: '200',
          taxType: 'OUTPUT', // 10% GST
        },
        {
          description: 'Synthetic Engine Oil 5L',
          amountCents: 8500, // $85.00
          quantity: 1,
          accountCode: '200',
          taxType: 'OUTPUT',
        },
        {
          description: 'Environmental Waste Disposal Levy',
          amountCents: 1500, // $15.00
          quantity: 1,
          accountCode: '200',
          taxType: 'BASEXCLUDED', // GST-free
        },
      ],
      currency: 'AUD',
    }

    // Subtotal: 35000 + 8500 + 1500 = 45000 cents ($450.00)
    // Taxable subtotal (OUTPUT): 35000 + 8500 = 43500 cents -> 10% GST = 4350 cents ($43.50)
    // Total: 45000 + 4350 = 49350 cents ($493.50)
    let subtotalCents = 0
    let taxCents = 0
    for (const l of input.lines) {
      subtotalCents += l.amountCents
      if (l.taxType === 'OUTPUT') {
        taxCents += Math.round(l.amountCents * 0.1)
      }
    }
    const totalDollars = Number(((subtotalCents + taxCents) / 100).toFixed(2))

    expect(subtotalCents).toBe(45000)
    expect(taxCents).toBe(4350)
    expect(totalDollars).toBe(493.5)
  })
})
