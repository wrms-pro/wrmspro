/**
 * A URL made safe to hand to an analytics service.
 *
 * Share links carry their secret in the path (`/share/invoice/<org>/<token>`),
 * the customer portal carries the workshop id, and query strings can carry
 * invitation tokens, redirect targets and search terms. Analytics tools record
 * the page URL on every event, so each of those would leave the application.
 */
export function redactAnalyticsUrl(url: string): string {
  let parsed: URL
  try {
    parsed = new URL(url, 'https://placeholder.invalid')
  } catch {
    return '[redacted]'
  }
  const path = parsed.pathname
    .replace(/^\/share\/([^/]+)\/[^/]+\/[^/]+/, '/share/$1/[org]/[token]')
    .replace(/^\/share\/terms\/[^/]+/, '/share/terms/[org]')
    .replace(/^\/portal\/[^/]+/, '/portal/[org]')
    // Record ids in app URLs (cuid/uuid) say nothing an analyst needs.
    .replace(/\/(c[a-z0-9]{20,}|[0-9a-f]{8}-[0-9a-f-]{27})(?=\/|$)/gi, '/[id]')
  const origin = parsed.origin === 'https://placeholder.invalid' ? '' : parsed.origin
  return `${origin}${path}`
}
