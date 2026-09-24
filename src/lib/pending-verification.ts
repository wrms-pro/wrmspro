/**
 * The address a verification link was just sent to, kept for the
 * verify-email page.
 *
 * With email verification required, sign-up creates no session, so that page
 * could not read the address from one: it said "we sent a link to ." and its
 * resend button posted an empty email. The sign-up and sign-in forms record
 * the address here; the page falls back to asking for it.
 *
 * sessionStorage, not a query string, so the address stays out of URLs,
 * history and access logs. Storage can be unavailable (private mode, blocked
 * site data), which only costs the pre-fill.
 */
const KEY = 'wrms:pending-verification-email'

export function rememberPendingVerificationEmail(email: string): void {
  try {
    sessionStorage.setItem(KEY, email.trim())
  } catch {
    // Storage unavailable: the page will ask for the address instead.
  }
}

export function readPendingVerificationEmail(): string {
  try {
    return sessionStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}
