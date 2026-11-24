/**
 * QuickBooks Online Accounting Integration Adapter
 *
 * Implements synchronization between WRMS Pro and Intuit QuickBooks Online:
 * - Scoped OAuth 2.0 Web Server flow with realmId capture
 * - Customer push and duplicate matching
 * - Invoice push with strict Australian GST (10%) and integer-cents preservation (ADR-010)
 * - Payment recording linked directly to customer and invoice
 * - Production and Sandbox environment support
 */

import {
  buildAuthorizationUrl,
  exchangeAuthorizationCode,
  refreshOAuthToken,
  type OAuthClientConfig,
  type TokenPayload,
} from '../Lib/oauthManager'

export const QUICKBOOKS_AUTH_CONFIG = {
  authorizeUrl: 'https://appcenter.intuit.com/connect/oauth2',
  tokenUrl: 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer',
  scopes: ['com.intuit.quickbooks.accounting'],
  scopeSeparator: ' ',
  tokenAuthMethod: 'client_secret_basic' as const,
}

export interface QuickBooksCustomerInput {
  displayName: string
  givenName?: string
  familyName?: string
  email?: string
  phone?: string
  addressLine1?: string
  city?: string
  state?: string
  postalCode?: string
  country?: string
}

export interface QuickBooksInvoiceLine {
  description: string
  amountCents: number // Integer cents (ADR-010)
  quantity?: number
  unitPriceCents?: number
  taxable?: boolean // Whether item is subject to tax
  taxRatePercent?: number // Explicit tax percentage if different from default 10% (e.g. 0 for GST-free)
  taxCode?: string // QBO TaxCode value if specified (e.g. 'TAX', 'NON', 'GST', 'FRE')
  itemType?: 'labor' | 'part' | 'fee'
}

export interface QuickBooksInvoiceInput {
  qboCustomerId: string
  invoiceNumber: string
  issueDateIso: string // YYYY-MM-DD
  dueDateIso?: string // YYYY-MM-DD
  lines: QuickBooksInvoiceLine[]
  customerMemo?: string
  currency?: string // Default 'AUD'
  explicitTaxCents?: number // Optional explicit tax amount in integer cents from approved invoice
}

export interface QuickBooksPaymentInput {
  qboCustomerId: string
  qboInvoiceId: string
  amountCents: number // Integer cents
  paymentDateIso: string // YYYY-MM-DD
  paymentMethod?: string // 'CreditCard', 'Cash', 'BankTransfer'
  referenceNumber?: string
}

function getApiBase(realmId: string, useSandbox = false): string {
  const host = useSandbox ? 'sandbox-quickbooks.api.intuit.com' : 'quickbooks.api.intuit.com'
  return `https://${host}/v3/company/${encodeURIComponent(realmId)}`
}

export function getQuickBooksOAuthUrl(
  clientId: string,
  redirectUri: string,
  state: string
): string {
  const config: OAuthClientConfig = {
    ...QUICKBOOKS_AUTH_CONFIG,
    clientId,
    clientSecret: '',
    redirectUri,
  }
  return buildAuthorizationUrl(config, state)
}

export async function exchangeQuickBooksCode(
  clientId: string,
  clientSecret: string,
  redirectUri: string,
  code: string
): Promise<TokenPayload> {
  const config: OAuthClientConfig = {
    ...QUICKBOOKS_AUTH_CONFIG,
    clientId,
    clientSecret,
    redirectUri,
  }
  return exchangeAuthorizationCode(config, code)
}

export async function refreshQuickBooksToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string
): Promise<TokenPayload> {
  const config: OAuthClientConfig = {
    ...QUICKBOOKS_AUTH_CONFIG,
    clientId,
    clientSecret,
    redirectUri: '',
  }
  return refreshOAuthToken(config, refreshToken)
}

/** Finds or creates a customer in QuickBooks Online. */
export async function syncQuickBooksCustomer(
  accessToken: string,
  realmId: string,
  customer: QuickBooksCustomerInput,
  useSandbox = false
): Promise<{ qboCustomerId: string; syncToken: string; isNew: boolean }> {
  const base = getApiBase(realmId, useSandbox)

  // Query existing customer by email if provided
  if (customer.email?.trim()) {
    const escapedEmail = customer.email.trim().replace(/'/g, "\\'")
    const query = `select * from Customer where PrimaryEmailAddr = '${escapedEmail}' maxresults 1`
    const searchRes = await fetch(`${base}/query?query=${encodeURIComponent(query)}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    })
    if (searchRes.ok) {
      const searchData = await searchRes.json()
      const existing = searchData.QueryResponse?.Customer?.[0]
      if (existing?.Id) {
        return {
          qboCustomerId: existing.Id,
          syncToken: existing.SyncToken || '0',
          isNew: false,
        }
      }
    }
  }

  // Create new customer
  const body: Record<string, any> = {
    DisplayName: customer.displayName.trim(),
    GivenName: customer.givenName?.trim(),
    FamilyName: customer.familyName?.trim(),
  }

  if (customer.email?.trim()) {
    body.PrimaryEmailAddr = { Address: customer.email.trim() }
  }
  if (customer.phone?.trim()) {
    body.PrimaryPhone = { FreeFormNumber: customer.phone.trim() }
  }
  if (customer.addressLine1?.trim()) {
    body.BillAddr = {
      Line1: customer.addressLine1.trim(),
      City: customer.city?.trim(),
      CountrySubDivisionCode: customer.state?.trim(),
      PostalCode: customer.postalCode?.trim(),
      Country: customer.country?.trim() || 'Australia',
    }
  }

  const res = await fetch(`${base}/customer`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    const msg = err.Fault?.Error?.[0]?.Message || res.statusText
    throw new Error(`QuickBooks customer sync failed: ${msg}`)
  }

  const data = await res.json()
  const created = data.Customer
  return {
    qboCustomerId: created.Id,
    syncToken: created.SyncToken || '0',
    isNew: true,
  }
}

/**
 * Pushes an invoice to QuickBooks Online.
 * Enforces Australian GST (10%) and exact integer-cent accounting.
 */
export async function syncQuickBooksInvoice(
  accessToken: string,
  realmId: string,
  invoice: QuickBooksInvoiceInput,
  useSandbox = false
): Promise<{
  qboInvoiceId: string
  docNumber: string
  syncToken: string
  totalAmountDollars: number
}> {
  const base = getApiBase(realmId, useSandbox)

  let subtotalCents = 0
  let calculatedTaxCents = 0

  const lines = invoice.lines.map((line, index) => {
    subtotalCents += line.amountCents
    const lineDollars = Number((line.amountCents / 100).toFixed(2))

    // Tax calculation: respect line.taxRatePercent if provided; default to 10% only if taxable !== false
    let lineTaxCents = 0
    if (line.taxable === false || line.taxRatePercent === 0) {
      lineTaxCents = 0
    } else if (line.taxRatePercent !== undefined) {
      lineTaxCents = Math.round(line.amountCents * (line.taxRatePercent / 100))
    } else {
      lineTaxCents = Math.round(line.amountCents * 0.1) // Default 10% Australian GST
    }
    calculatedTaxCents += lineTaxCents

    const taxCodeValue =
      line.taxCode || (line.taxable === false || line.taxRatePercent === 0 ? 'NON' : 'TAX')

    return {
      LineNum: index + 1,
      Description: line.description,
      Amount: lineDollars,
      DetailType: 'SalesItemLineDetail',
      SalesItemLineDetail: {
        Qty: line.quantity || 1,
        UnitPrice: line.unitPriceCents
          ? Number((line.unitPriceCents / 100).toFixed(2))
          : lineDollars,
        TaxCodeRef: {
          value: taxCodeValue,
        },
      },
    }
  })

  const taxCents =
    invoice.explicitTaxCents !== undefined ? invoice.explicitTaxCents : calculatedTaxCents
  const totalCents = subtotalCents + taxCents
  const totalAmountDollars = Number((totalCents / 100).toFixed(2))

  const body: Record<string, any> = {
    DocNumber: invoice.invoiceNumber,
    TxnDate: invoice.issueDateIso,
    DueDate: invoice.dueDateIso || invoice.issueDateIso,
    CustomerRef: { value: invoice.qboCustomerId },
    Line: lines,
    CustomerMemo: invoice.customerMemo ? { value: invoice.customerMemo } : undefined,
    GlobalTaxCalculation: 'TaxExcluded',
  }

  const res = await fetch(`${base}/invoice`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    const msg = err.Fault?.Error?.[0]?.Message || res.statusText
    throw new Error(`QuickBooks invoice sync failed: ${msg}`)
  }

  const data = await res.json()
  const created = data.Invoice
  return {
    qboInvoiceId: created.Id,
    docNumber: created.DocNumber,
    syncToken: created.SyncToken || '0',
    totalAmountDollars,
  }
}

/** Pushes a payment to QuickBooks Online, linking it to the customer and invoice. */
export async function syncQuickBooksPayment(
  accessToken: string,
  realmId: string,
  payment: QuickBooksPaymentInput,
  useSandbox = false
): Promise<{ qboPaymentId: string; totalAmountDollars: number }> {
  const base = getApiBase(realmId, useSandbox)
  const amountDollars = Number((payment.amountCents / 100).toFixed(2))

  const body = {
    CustomerRef: { value: payment.qboCustomerId },
    TotalAmt: amountDollars,
    TxnDate: payment.paymentDateIso,
    PaymentRefNum: payment.referenceNumber,
    Line: [
      {
        Amount: amountDollars,
        LinkedTxn: [
          {
            TxnId: payment.qboInvoiceId,
            TxnType: 'Invoice',
          },
        ],
      },
    ],
  }

  const res = await fetch(`${base}/payment`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    const msg = err.Fault?.Error?.[0]?.Message || res.statusText
    throw new Error(`QuickBooks payment sync failed: ${msg}`)
  }

  const data = await res.json()
  const created = data.Payment
  return {
    qboPaymentId: created.Id,
    totalAmountDollars: created.TotalAmt,
  }
}
