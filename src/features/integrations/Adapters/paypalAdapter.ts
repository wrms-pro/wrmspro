/**
 * PayPal Payments Adapter for Australian Dollars (AUD)
 *
 * Implements PayPal REST API v2 for customer portal invoice settlement:
 * - Order creation with exact integer cents conversion
 * - Order capture upon customer approval
 * - Automatic status reporting
 */

export interface PayPalConfig {
  clientId: string
  clientSecret: string
  useSandbox?: boolean
}

function getPayPalApiBase(useSandbox = false): string {
  return useSandbox ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com'
}

/** Obtains an OAuth2 bearer token from PayPal client credentials. */
export async function getPayPalAccessToken(config: PayPalConfig): Promise<string> {
  const base = getPayPalApiBase(config.useSandbox)
  const auth = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64')

  const res = await fetch(`${base}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  })

  if (!res.ok) {
    throw new Error(`PayPal authentication failed: ${res.statusText}`)
  }

  const data = await res.json()
  return data.access_token
}

/**
 * Converts integer cents to PayPal decimal amount string with 2 decimal places.
 * Example: 100 cents -> '1.00', 1 cent -> '0.01', 0 cents -> '0.00'.
 */
export function formatPayPalAmount(amountCents: number): string {
  return (amountCents / 100).toFixed(2)
}

/** Creates a PayPal order for an invoice. */
export async function createPayPalOrder(
  config: PayPalConfig,
  order: {
    invoiceNumber: string
    amountCents: number
    currency?: string // Default 'AUD'
    description?: string
  }
): Promise<{ orderId: string; approveUrl?: string }> {
  const accessToken = await getPayPalAccessToken(config)
  const base = getPayPalApiBase(config.useSandbox)
  const valueDollars = formatPayPalAmount(order.amountCents)

  const body = {
    intent: 'CAPTURE',
    purchase_units: [
      {
        reference_id: order.invoiceNumber,
        description: order.description || `Invoice #${order.invoiceNumber}`,
        amount: {
          currency_code: order.currency || 'AUD',
          value: valueDollars,
        },
      },
    ],
  }

  const res = await fetch(`${base}/v2/checkout/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(`PayPal order creation failed: ${err.message || res.statusText}`)
  }

  const data = await res.json()
  const approveLink = data.links?.find((l: any) => l.rel === 'approve')

  return {
    orderId: data.id,
    approveUrl: approveLink?.href,
  }
}

/** Captures an approved PayPal order. */
export async function capturePayPalOrder(
  config: PayPalConfig,
  orderId: string
): Promise<{ captureId: string; status: string; amountCents: number }> {
  const accessToken = await getPayPalAccessToken(config)
  const base = getPayPalApiBase(config.useSandbox)

  const res = await fetch(`${base}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(`PayPal order capture failed: ${err.message || res.statusText}`)
  }

  const data = await res.json()
  const capture = data.purchase_units?.[0]?.payments?.captures?.[0]
  const amountStr = capture?.amount?.value || '0'
  const amountCents = Math.round(parseFloat(amountStr) * 100)

  return {
    captureId: capture?.id || data.id,
    status: data.status,
    amountCents,
  }
}
