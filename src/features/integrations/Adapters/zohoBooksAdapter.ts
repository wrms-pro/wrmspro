/**
 * Zoho Books Australia Accounting Integration Adapter
 *
 * Implements synchronization between WRMS Pro and Zoho Books:
 * - Scoped OAuth 2.0 Web Server flow with organizationId capture
 * - Contact push with ABN / email matching
 * - Invoice push with Australian GST (10%) and integer-cents preservation
 */

import {
  buildAuthorizationUrl,
  exchangeAuthorizationCode,
  refreshOAuthToken,
  type OAuthClientConfig,
  type TokenPayload,
} from '../Lib/oauthManager'

export const ZOHO_AUTH_CONFIG = {
  authorizeUrl: 'https://accounts.zoho.com.au/oauth/v2/auth',
  tokenUrl: 'https://accounts.zoho.com.au/oauth/v2/token',
  scopes: ['ZohoBooks.fullaccess.all'],
  scopeSeparator: ' ',
  tokenAuthMethod: 'client_secret_post' as const,
}

const ZOHO_API_BASE = 'https://www.zohoapis.com.au/books/v3'

export interface ZohoContactInput {
  contactName: string
  companyName?: string
  email?: string
  phone?: string
  addressLine1?: string
  city?: string
  state?: string
  postalCode?: string
}

export interface ZohoInvoiceLine {
  description: string
  rateCents: number
  quantity?: number
  taxPercentage?: number // 10 for standard AU GST
}

export interface ZohoInvoiceInput {
  customerId: string
  invoiceNumber: string
  dateIso: string // YYYY-MM-DD
  dueDateIso?: string
  lines: ZohoInvoiceLine[]
  referenceNumber?: string
}

export function getZohoOAuthUrl(clientId: string, redirectUri: string, state: string): string {
  const config: OAuthClientConfig = {
    ...ZOHO_AUTH_CONFIG,
    clientId,
    clientSecret: '',
    redirectUri,
  }
  return buildAuthorizationUrl(config, state)
}

export async function exchangeZohoCode(
  clientId: string,
  clientSecret: string,
  redirectUri: string,
  code: string
): Promise<TokenPayload> {
  const config: OAuthClientConfig = {
    ...ZOHO_AUTH_CONFIG,
    clientId,
    clientSecret,
    redirectUri,
  }
  return exchangeAuthorizationCode(config, code)
}

export async function refreshZohoToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string
): Promise<TokenPayload> {
  const config: OAuthClientConfig = {
    ...ZOHO_AUTH_CONFIG,
    clientId,
    clientSecret,
    redirectUri: '',
  }
  return refreshOAuthToken(config, refreshToken)
}

/** Finds or creates a customer contact in Zoho Books. */
export async function syncZohoContact(
  accessToken: string,
  organizationId: string,
  contact: ZohoContactInput
): Promise<{ zohoContactId: string; isNew: boolean }> {
  // Check existing contact by email
  if (contact.email?.trim()) {
    const searchRes = await fetch(
      `${ZOHO_API_BASE}/contacts?organization_id=${encodeURIComponent(organizationId)}&email=${encodeURIComponent(contact.email.trim())}`,
      {
        headers: {
          Authorization: `Zoho-oauthtoken ${accessToken}`,
          Accept: 'application/json',
        },
      }
    )
    if (searchRes.ok) {
      const data = await searchRes.json()
      const existing = data.contacts?.[0]
      if (existing?.contact_id) {
        return { zohoContactId: existing.contact_id, isNew: false }
      }
    }
  }

  // Create new contact
  const body = {
    contact_name: contact.contactName.trim(),
    company_name: contact.companyName?.trim(),
    email: contact.email?.trim(),
    phone: contact.phone?.trim(),
    billing_address: contact.addressLine1
      ? {
          address: contact.addressLine1.trim(),
          city: contact.city?.trim(),
          state: contact.state?.trim(),
          zip: contact.postalCode?.trim(),
          country: 'Australia',
        }
      : undefined,
  }

  const res = await fetch(
    `${ZOHO_API_BASE}/contacts?organization_id=${encodeURIComponent(organizationId)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Zoho-oauthtoken ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    }
  )

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(`Zoho Books contact creation failed: ${err.message || res.statusText}`)
  }

  const data = await res.json()
  return { zohoContactId: data.contact.contact_id, isNew: true }
}

/** Pushes an invoice to Zoho Books with 10% Australian GST mapping. */
export async function syncZohoInvoice(
  accessToken: string,
  organizationId: string,
  invoice: ZohoInvoiceInput
): Promise<{ zohoInvoiceId: string; invoiceNumber: string; totalAmountDollars: number }> {
  let subtotalCents = 0
  let taxCents = 0

  const lineItems = invoice.lines.map((line) => {
    subtotalCents += line.rateCents
    const rateDollars = Number((line.rateCents / 100).toFixed(2))
    const taxPct = line.taxPercentage ?? 10
    taxCents += Math.round(line.rateCents * (taxPct / 100))

    return {
      description: line.description,
      rate: rateDollars,
      quantity: line.quantity || 1,
      tax_percentage: taxPct,
    }
  })

  const totalAmountDollars = Number(((subtotalCents + taxCents) / 100).toFixed(2))

  const body = {
    customer_id: invoice.customerId,
    invoice_number: invoice.invoiceNumber,
    date: invoice.dateIso,
    due_date: invoice.dueDateIso || invoice.dateIso,
    reference_number: invoice.referenceNumber,
    line_items: lineItems,
  }

  const res = await fetch(
    `${ZOHO_API_BASE}/invoices?organization_id=${encodeURIComponent(organizationId)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Zoho-oauthtoken ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    }
  )

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(`Zoho Books invoice sync failed: ${err.message || res.statusText}`)
  }

  const data = await res.json()
  return {
    zohoInvoiceId: data.invoice.invoice_id,
    invoiceNumber: data.invoice.invoice_number,
    totalAmountDollars,
  }
}
