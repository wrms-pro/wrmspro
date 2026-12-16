/**
 * Credentials stored as app settings never travel to the browser.
 *
 * The settings getters returned every value verbatim, and the pages that call
 * them hand the map to client components -- so the Stripe secret key, SMTP
 * password, SMS auth tokens and PayPal/Vipps client secrets were in the page
 * payload of Company, Invoice, Localization, Workshop, Payment and Providers,
 * readable by any member whose role could view settings. The AI and WhatsApp
 * forms already masked theirs; this does the same for everything else, in one
 * place.
 *
 * Reads replace a stored secret with SECRET_MASK, which still tells the form
 * "one is saved". Writes drop any secret whose value is still the mask, so
 * saving a form without retyping the key keeps the key.
 *
 * Server code that needs the real value (sending an email, taking a payment)
 * reads the database directly and is unaffected.
 */

/** Same glyphs the WhatsApp and AI forms already use. */
export const SECRET_MASK = '••••••••••••••••'

/** The last segment of a key that marks it as a credential. */
const SECRET_NAME =
  /^(pass|password|secret|secretkey|apikey|apisecret|authtoken|bottoken|accesstoken|refreshtoken|token|signingsecret|secretaccesskey|clientsecret|subscriptionkey|appsecret|webhooksecret)$/i

/**
 * Secrets that are meant to be read: each is part of a webhook URL the owner
 * pastes into a provider's console, and the settings page shows that URL.
 */
const SHOWN_ON_PURPOSE = new Set(['sms.webhookSecret', 'telegram.webhookSecret'])

export function isSecretSetting(key: string): boolean {
  if (SHOWN_ON_PURPOSE.has(key)) return false
  const last = key.slice(key.lastIndexOf('.') + 1)
  return SECRET_NAME.test(last)
}

/** A copy of a settings map with every stored secret replaced by the mask. */
export function maskSecretSettings<T extends Record<string, string>>(settings: T): T {
  const masked: Record<string, string> = { ...settings }
  for (const [key, value] of Object.entries(masked)) {
    if (value && isSecretSetting(key)) masked[key] = SECRET_MASK
  }
  return masked as T
}

/**
 * Entries to write, without the secrets the user did not retype. A paste that
 * lands beside the mask rather than replacing it is not a new key either.
 */
export function withoutUntouchedSecrets(entries: Record<string, string>): Record<string, string> {
  const kept: Record<string, string> = {}
  for (const [key, value] of Object.entries(entries)) {
    if (isSecretSetting(key) && typeof value === 'string' && value.includes(SECRET_MASK)) continue
    kept[key] = value
  }
  return kept
}
