/**
 * Meta WhatsApp Cloud API Direct Adapter
 *
 * Implements direct integration with Meta WhatsApp Cloud API (v21.0)
 * without third-party aggregator markups, while preserving WRMS Pro's internal billing ledger.
 */

export interface WhatsAppMetaConfig {
  accessToken: string
  phoneNumberId: string
  businessAccountId?: string
}

const META_API_BASE = 'https://graph.facebook.com/v21.0'

export async function sendMetaWhatsAppMessage(
  config: WhatsAppMetaConfig,
  to: string,
  message: string
): Promise<{ messageId: string }> {
  // Normalize Australian mobile: e.g. 0412345678 -> 61412345678
  let recipient = to.replace(/[^0-9]/g, '')
  if (recipient.startsWith('04') && recipient.length === 10) {
    recipient = '61' + recipient.slice(1)
  }

  const res = await fetch(`${META_API_BASE}/${encodeURIComponent(config.phoneNumberId)}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipient,
      type: 'text',
      text: { body: message },
    }),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(`Meta WhatsApp send failed: ${err.error?.message || res.statusText}`)
  }

  const data = await res.json()
  return { messageId: data.messages?.[0]?.id }
}

export async function validateMetaWhatsAppCredentials(
  config: WhatsAppMetaConfig
): Promise<boolean> {
  const res = await fetch(`${META_API_BASE}/${encodeURIComponent(config.phoneNumberId)}`, {
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
    },
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(`Meta WhatsApp credentials invalid: ${err.error?.message || res.statusText}`)
  }

  return true
}
