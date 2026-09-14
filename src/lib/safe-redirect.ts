/**
 * Where a `?redirect=` parameter is allowed to send someone.
 *
 * The sign-in and sign-up pages, the onboarding wizard and the forms behind
 * them all honour a `redirect` query parameter so that a deep link survives
 * authentication. Each of them consumed it raw: `router.push` and `redirect()`
 * both accept absolute URLs, so `/auth/sign-up?redirect=https://evil.example`
 * bounced a freshly signed-in user off-site -- an open redirect, and the kind
 * a phishing mail is built around. Sign-in had a guard; nothing else did.
 *
 * Accepted: a path on this origin -- one leading slash, not followed by a
 * second slash or a backslash, which browsers read as a scheme-relative URL.
 * Anything else falls back.
 */
export function safeInternalPath(
  value: string | null | undefined,
  fallback = '/dashboard'
): string {
  if (!value) return fallback
  if (!/^\/(?![/\\])/.test(value)) return fallback
  // A control character cannot be part of a path we issued.
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) return fallback
  }
  return value
}
