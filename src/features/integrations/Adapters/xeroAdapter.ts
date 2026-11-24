/**
 * Xero Accounting Integration Adapter for Australia
 *
 * Implements synchronization between WRMS Pro and Xero Accounting:
 * - Scoped OAuth 2.0 PKCE flow with tenantId capture
 * - Contact push with ABN / email matching
 * - Invoice push with strict Australian GST (10% OUTPUT tax code) and integer-cents preservation (ADR-010)
 * - Payment recording linked directly to customer and invoice
 */

import {
  buildAuthorizationUrl,
  exchangeAuthorizationCode,
  refreshOAuthToken,
  type OAuthClientConfig,
  type TokenPayload,
} from '../Lib/oauthManager'

export const XERO_AUTH_CONFIG = {
  authorizeUrl: 'https://login.xero.com/identity/connect/authorize',
  tokenUrl: 'https://identity.xero.com/connect/token',
  scopes: [
    'openid',
    'profile',
    'email',
    'accounting.transactions',
    'accounting.contacts',
    'offline_access',
  ],
  scopeSeparator: ' ',
  tokenAuthMethod: 'client_secret_post' as const,
}

const XERO_API_BASE = 'https://api.xero.com/api.xro/2.0'

export interface XeroContactInput {
  name: string
  firstName?: string
  lastName?: string
  email?: string
  phone?: string
  addressLine1?: string
  city?: string
  state?: string
  postalCode?: string
  taxNumber?: string // ABN
}

export interface XeroInvoiceLine {
  description: string
  amountCents: number // Integer cents (ADR-010)
  quantity?: number
  unitPriceCents?: number
  accountCode?: string // Default '200' Sales
  taxType?: 'OUTPUT' | 'BASEXCLUDED' | 'EXEMPTEXPENSES' // 10% GST in Australia
}

export interface XeroInvoiceInput {
  xeroContactId: string
  invoiceNumber: string
  issueDateIso: string // YYYY-MM-DD
  dueDateIso?: string // YYYY-MM-DD
  reference?: string
  lines: XeroInvoiceLine[]
  currency?: string // Default 'AUD'
}

export interface XeroPaymentInput {
  xeroInvoiceId: string
  xeroAccountId: string
  amountCents: number
  paymentDateIso: string
  reference?: string
}

export function getXeroOAuthUrl(clientId: string, redirectUri: string, state: string): string {
  const config: OAuthClientConfig = {
    ...XERO_AUTH_CONFIG,
    clientId,
    clientSecret: '',
    redirectUri,
  }
  return buildAuthorizationUrl(config, state)
}

export async function exchangeXeroCode(
  clientId: string,
  clientSecret: string,
  redirectUri: string,
  code: string
): Promise<TokenPayload> {
  const config: OAuthClientConfig = {
    ...XERO_AUTH_CONFIG,
    clientId,
    clientSecret,
    redirectUri,
  }
  return exchangeAuthorizationCode(config, code)
}

export async function refreshXeroToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string
): Promise<TokenPayload> {
  const config: OAuthClientConfig = {
    ...XERO_AUTH_CONFIG,
    clientId,
    clientSecret,
    redirectUri: '',
  }
  return refreshOAuthToken(config, refreshToken)
}

/** Retrieves authorized Xero tenants (organisations) for an access token. */
export async function getXeroConnections(
  accessToken: string
): Promise<Array<{ id: string; tenantId: string; tenantType: string; tenantName: string }>> {
  const res = await fetch('https://api.xero.com/connections', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
  })
  if (!res.ok) {
    throw new Error(`Failed to fetch Xero connections: ${res.statusText}`)
  }
  return res.json()
}

/** Finds or creates a Contact in Xero. */
export async function syncXeroContact(
  accessToken: string,
  tenantId: string,
  contact: XeroContactInput
): Promise<{ xeroContactId: string; isNew: boolean }> {
  // Check if contact already exists by email
  if (contact.email?.trim()) {
    const encodedWhere = encodeURIComponent(`EmailAddress=="${contact.email.trim()}"`)
    const searchRes = await fetch(`${XERO_API_BASE}/Contacts?where=${encodedWhere}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'xero-tenant-id': tenantId,
        Accept: 'application/json',
      },
    })
    if (searchRes.ok) {
      const data = await searchRes.json()
      const existing = data.Contacts?.[0]
      if (existing?.ContactID) {
        return { xeroContactId: existing.ContactID, isNew: false }
      }
    }
  }

  // Create new contact
  const body = {
    Contacts: [
      {
        Name: contact.name.trim(),
        FirstName: contact.firstName?.trim(),
        LastName: contact.lastName?.trim(),
        EmailAddress: contact.email?.trim(),
        TaxNumber: contact.taxNumber?.trim(),
        Phones: contact.phone
          ? [{ PhoneType: 'DEFAULT', PhoneNumber: contact.phone.trim() }]
          : undefined,
        Addresses: contact.addressLine1
          ? [
              {
                AddressType: 'STREET',
                AddressLine1: contact.addressLine1.trim(),
                City: contact.city?.trim(),
                Region: contact.state?.trim(),
                PostalCode: contact.postalCode?.trim(),
                Country: 'Australia',
              },
            ]
          : undefined,
      },
    ],
  }

  const res = await fetch(`${XERO_API_BASE}/Contacts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'xero-tenant-id': tenantId,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    const msg = err.Elements?.[0]?.ValidationErrors?.[0]?.Message || res.statusText
    throw new Error(`Xero contact sync failed: ${msg}`)
  }

  const data = await res.json()
  const created = data.Contacts?.[0]
  return { xeroContactId: created.ContactID, isNew: true }
}

/** Pushes an invoice to Xero with Australian 10% GST mapping. */
export async function syncXeroInvoice(
  accessToken: string,
  tenantId: string,
  invoice: XeroInvoiceInput
): Promise<{ xeroInvoiceId: string; invoiceNumber: string; totalAmountDollars: number }> {
  let subtotalCents = 0
  let taxCents = 0

  const lineItems = invoice.lines.map((line) => {
    subtotalCents += line.amountCents
    const lineDollars = Number((line.amountCents / 100).toFixed(2))
    const taxType = line.taxType || 'OUTPUT' // Standard Australian 10% GST

    if (taxType === 'OUTPUT') {
      taxCents += Math.round(line.amountCents * 0.1)
    }

    return {
      Description: line.description,
      Quantity: line.quantity || 1,
      UnitAmount: line.unitPriceCents
        ? Number((line.unitPriceCents / 100).toFixed(2))
        : lineDollars,
      AccountCode: line.accountCode || '200',
      TaxType: taxType,
    }
  })

  const totalAmountDollars = Number(((subtotalCents + taxCents) / 100).toFixed(2))

  const body = {
    Invoices: [
      {
        Type: 'ACCREC', // Sales Invoice
        Contact: { ContactID: invoice.xeroContactId },
        InvoiceNumber: invoice.invoiceNumber,
        Reference: invoice.reference,
        Date: invoice.issueDateIso,
        DueDate: invoice.dueDateIso || invoice.issueDateIso,
        LineAmountTypes: 'Exclusive', // Lines are pre-GST; Xero calculates or applies 10%
        LineItems: lineItems,
        Status: 'AUTHORISED',
        CurrencyCode: invoice.currency || 'AUD',
      },
    ],
  }

  const res = await fetch(`${XERO_API_BASE}/Invoices`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'xero-tenant-id': tenantId,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    const msg = err.Elements?.[0]?.ValidationErrors?.[0]?.Message || res.statusText
    throw new Error(`Xero invoice sync failed: ${msg}`)
  }

  const data = await res.json()
  const created = data.Invoices?.[0]
  return {
    xeroInvoiceId: created.InvoiceID,
    invoiceNumber: created.InvoiceNumber,
    totalAmountDollars,
  }
}

/** Pushes a settled payment to Xero, linking it to the invoice. */
export async function syncXeroPayment(
  accessToken: string,
  tenantId: string,
  payment: XeroPaymentInput
): Promise<{ xeroPaymentId: string; amountDollars: number }> {
  const amountDollars = Number((payment.amountCents / 100).toFixed(2))

  const body = {
    Payments: [
      {
        Invoice: { InvoiceID: payment.xeroInvoiceId },
        Account: { AccountID: payment.xeroAccountId },
        Date: payment.paymentDateIso,
        Amount: amountDollars,
        Reference: payment.reference,
      },
    ],
  }

  const res = await fetch(`${XERO_API_BASE}/Payments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'xero-tenant-id': tenantId,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    const msg = err.Elements?.[0]?.ValidationErrors?.[0]?.Message || res.statusText
    throw new Error(`Xero payment sync failed: ${msg}`)
  }

  const data = await res.json()
  const created = data.Payments?.[0]
  return {
    xeroPaymentId: created.PaymentID,
    amountDollars: created.Amount,
  }
}
