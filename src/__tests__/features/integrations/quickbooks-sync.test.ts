import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  exchangeQuickBooksCode,
  getQuickBooksOAuthUrl,
  syncQuickBooksCustomer,
  syncQuickBooksInvoice,
  syncQuickBooksPayment,
} from '@/features/integrations/Adapters/quickbooksAdapter'

describe('QuickBooks Online Accounting Integration Adapter', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('generates Intuit OAuth 2.0 authorization URL', () => {
    const url = getQuickBooksOAuthUrl(
      'intuit-client-id-xyz',
      'https://app.wrmspro.com.au/api/integrations/oauth/quickbooks/callback',
      'qb-state-nonce'
    )

    expect(url).toContain('appcenter.intuit.com/connect/oauth2')
    expect(url).toContain('client_id=intuit-client-id-xyz')
    expect(url).toContain('scope=com.intuit.quickbooks.accounting')
    expect(url).toContain('state=qb-state-nonce')
  })

  it('exchanges code using Basic auth header against Intuit token endpoint', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        access_token: 'qb-access-token',
        refresh_token: 'qb-refresh-token',
        expires_in: 3600,
        token_type: 'bearer',
      }),
    })
    vi.stubGlobal('fetch', mockFetch)

    const payload = await exchangeQuickBooksCode(
      'my-qb-client',
      'my-qb-secret',
      'https://app.wrmspro.com.au/api/integrations/oauth/quickbooks/callback',
      'intuit-auth-code'
    )

    expect(payload.accessToken).toBe('qb-access-token')
    expect(payload.refreshToken).toBe('qb-refresh-token')

    const expectedCredentials = Buffer.from('my-qb-client:my-qb-secret').toString('base64')
    expect(mockFetch).toHaveBeenCalledWith(
      'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: `Basic ${expectedCredentials}`,
        }),
      })
    )
  })

  describe('Customer Sync', () => {
    it('returns existing QuickBooks customer when matched by email', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          QueryResponse: {
            Customer: [
              { Id: 'qbo-cust-101', DisplayName: 'John Smith Auto', SyncToken: '3' },
            ],
          },
        }),
      })
      vi.stubGlobal('fetch', mockFetch)

      const res = await syncQuickBooksCustomer(
        'qb-token',
        'realm-12345',
        {
          displayName: 'John Smith Auto',
          email: 'john@example.com.au',
        },
        true // sandbox
      )

      expect(res).toEqual({
        qboCustomerId: 'qbo-cust-101',
        syncToken: '3',
        isNew: false,
      })
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('sandbox-quickbooks.api.intuit.com/v3/company/realm-12345/query'),
        expect.any(Object)
      )
    })

    it('creates new QuickBooks customer when not found', async () => {
      const mockFetch = vi
        .fn()
        // First call: query returns no customers
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ QueryResponse: {} }),
        })
        // Second call: create customer
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            Customer: { Id: 'qbo-cust-202', DisplayName: 'Alice Walker', SyncToken: '0' },
          }),
        })
      vi.stubGlobal('fetch', mockFetch)

      const res = await syncQuickBooksCustomer(
        'qb-token',
        'realm-12345',
        {
          displayName: 'Alice Walker',
          givenName: 'Alice',
          familyName: 'Walker',
          email: 'alice@walker.com.au',
          phone: '0412345678',
          addressLine1: '123 Pitt St',
          city: 'Sydney',
          state: 'NSW',
          postalCode: '2000',
        },
        false // live
      )

      expect(res).toEqual({
        qboCustomerId: 'qbo-cust-202',
        syncToken: '0',
        isNew: true,
      })
      expect(mockFetch).toHaveBeenLastCalledWith(
        'https://quickbooks.api.intuit.com/v3/company/realm-12345/customer',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"DisplayName":"Alice Walker"'),
        })
      )
    })
  })

  describe('Invoice Sync (with 10% Australian GST & Integer-Cents Preservation)', () => {
    it('creates invoice preserving 10% AUD GST and integer-cent precision', async () => {
      let sentBody: any = null
      const mockFetch = vi.fn().mockImplementation(async (_url, options) => {
        sentBody = JSON.parse(options.body)
        return {
          ok: true,
          json: async () => ({
            Invoice: {
              Id: 'qbo-inv-5001',
              DocNumber: 'INV-2026-0042',
              SyncToken: '0',
            },
          }),
        }
      })
      vi.stubGlobal('fetch', mockFetch)

      // Labor: $200.00 (20000 cents), Parts: $150.00 (15000 cents)
      // Subtotal: $350.00 (35000 cents)
      // Australian GST (10%): $35.00 (3500 cents)
      // Total: $385.00 (38500 cents)
      const res = await syncQuickBooksInvoice(
        'qb-token',
        'realm-12345',
        {
          qboCustomerId: 'qbo-cust-101',
          invoiceNumber: 'INV-2026-0042',
          issueDateIso: '2026-11-21',
          dueDateIso: '2026-12-05',
          customerMemo: 'Thank you for servicing your vehicle with WRMS Pro',
          lines: [
            {
              description: 'Major Logbook Service & Inspection (Labor)',
              amountCents: 20000,
              quantity: 2,
              unitPriceCents: 10000,
              taxable: true,
              itemType: 'labor',
            },
            {
              description: 'Synthetic Engine Oil 5W-30 5L (Part)',
              amountCents: 15000,
              quantity: 1,
              unitPriceCents: 15000,
              taxable: true,
              itemType: 'part',
            },
          ],
        },
        false // live
      )

      expect(res).toEqual({
        qboInvoiceId: 'qbo-inv-5001',
        docNumber: 'INV-2026-0042',
        syncToken: '0',
        totalAmountDollars: 385,
      })

      // Verify line items and tax calculation in sent payload
      expect(sentBody.DocNumber).toBe('INV-2026-0042')
      expect(sentBody.Line).toHaveLength(2)
      expect(sentBody.Line[0].Amount).toBe(200)
      expect(sentBody.Line[0].SalesItemLineDetail.TaxCodeRef.value).toBe('TAX')
      expect(sentBody.Line[1].Amount).toBe(150)
      expect(sentBody.Line[1].SalesItemLineDetail.TaxCodeRef.value).toBe('TAX')
      expect(sentBody.GlobalTaxCalculation).toBe('TaxExcluded')
    })

    it('supports custom tax rates and tax-exempt lines without forcing 10% GST', async () => {
      let sentBody: any = null
      const mockFetch = vi.fn().mockImplementation(async (_url, options) => {
        sentBody = JSON.parse(options.body)
        return {
          ok: true,
          json: async () => ({
            Invoice: {
              Id: 'qbo-inv-5002',
              DocNumber: 'INV-2026-0043',
              SyncToken: '0',
            },
          }),
        }
      })
      vi.stubGlobal('fetch', mockFetch)

      // Line 1: Tax-exempt export fee ($100.00, 0% tax)
      // Line 2: Standard taxable item ($50.00, 10% tax = $5.00)
      // Total: $155.00
      const res = await syncQuickBooksInvoice(
        'qb-token',
        'realm-12345',
        {
          qboCustomerId: 'qbo-cust-101',
          invoiceNumber: 'INV-2026-0043',
          issueDateIso: '2026-11-21',
          lines: [
            {
              description: 'GST-Free Diagnostic Export Fee',
              amountCents: 10000,
              taxable: false,
              taxRatePercent: 0,
              taxCode: 'FRE',
            },
            {
              description: 'Standard Workshop Labor',
              amountCents: 5000,
              taxable: true,
              taxRatePercent: 10,
              taxCode: 'TAX',
            },
          ],
        },
        false
      )

      expect(res.totalAmountDollars).toBe(155)
      expect(sentBody.Line[0].SalesItemLineDetail.TaxCodeRef.value).toBe('FRE')
      expect(sentBody.Line[1].SalesItemLineDetail.TaxCodeRef.value).toBe('TAX')
    })
  })

  describe('Payment Sync', () => {
    it('creates payment linked directly to customer and invoice', async () => {
      let sentBody: any = null
      const mockFetch = vi.fn().mockImplementation(async (_url, options) => {
        sentBody = JSON.parse(options.body)
        return {
          ok: true,
          json: async () => ({
            Payment: {
              Id: 'qbo-pmt-900',
              TotalAmt: 385,
            },
          }),
        }
      })
      vi.stubGlobal('fetch', mockFetch)

      const result = await syncQuickBooksPayment(
        'qb-token',
        'realm-12345',
        {
          qboCustomerId: 'qbo-cust-101',
          qboInvoiceId: 'qbo-inv-5001',
          amountCents: 38500, // $385.00
          paymentDateIso: '2026-11-21',
          referenceNumber: 'STRIPE-CH-12345',
        },
        false
      )

      expect(result).toEqual({
        qboPaymentId: 'qbo-pmt-900',
        totalAmountDollars: 385,
      })

      expect(sentBody.CustomerRef.value).toBe('qbo-cust-101')
      expect(sentBody.TotalAmt).toBe(385)
      expect(sentBody.Line[0].LinkedTxn[0]).toEqual({
        TxnId: 'qbo-inv-5001',
        TxnType: 'Invoice',
      })
    })
  })
})
