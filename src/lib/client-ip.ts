/**
 * The header the proxy sets with the resolved client address, and the
 * resolution itself.
 *
 * Better Auth keys its sign-in rate limit on the client IP. It reads a
 * forwarded header only when that header holds exactly one address (or when
 * every proxy hop is listed in `trustedProxies`); anything else counts as
 * untrustworthy and it falls back to one bucket shared by every visitor --
 * at which point a handful of wrong passwords from one person lock sign-in
 * for the whole userbase. Production sits behind CloudFront, which appends
 * the viewer's address to whatever `x-forwarded-for` arrived, so that header
 * carries two or more values and was never used.
 *
 * The proxy therefore resolves one address here and passes it on under
 * CLIENT_IP_HEADER, overwriting anything a client sent by that name.
 */
export const CLIENT_IP_HEADER = 'x-client-ip'

const PRIVATE_V4 = [/^10\./, /^127\./, /^169\.254\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./]

/** Loopback, link-local, RFC 1918 and RFC 4193 -- an internal hop, not a viewer. */
export function isInternalAddress(ip: string): boolean {
  if (ip === '::1' || ip.startsWith('::ffff:127.')) return true
  const lower = ip.toLowerCase()
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) return true
  return PRIVATE_V4.some((re) => re.test(ip))
}

/** `[2001:db8::1]:443` / `203.0.113.7:51234` -> the address alone. */
function stripPort(value: string): string {
  const bracketed = value.match(/^\[([^\]]+)\](?::\d+)?$/)
  if (bracketed) return bracketed[1]
  // One colon means IPv4 with a port; more means bare IPv6, leave it alone.
  const colons = value.split(':').length - 1
  return colons === 1 ? value.slice(0, value.indexOf(':')) : value
}

/**
 * Best available client address for a request, or null when none can be
 * trusted.
 *
 * Order:
 *  1. `cloudfront-viewer-address`: set by CloudFront itself, never by a
 *     client, when the distribution forwards it.
 *  2. `cf-connecting-ip` (Cloudflare) and `x-real-ip` (nginx): single-valued,
 *     written by the edge in front of us.
 *  3. `x-forwarded-for`: the rightmost address that is not an internal hop.
 *     Each proxy appends the address it received the request from, so the
 *     leftmost entry is whatever the client chose to send and the rightmost
 *     public one is what the edge actually saw.
 */
export function resolveClientIp(headers: Headers): string | null {
  const viewer = headers.get('cloudfront-viewer-address')
  if (viewer) return stripPort(viewer.trim())

  for (const name of ['cf-connecting-ip', 'x-real-ip']) {
    const value = headers.get(name)?.trim()
    if (value && !value.includes(',')) return value
  }

  const forwarded = headers.get('x-forwarded-for')
  if (!forwarded) return null
  const hops = forwarded
    .split(',')
    .map((hop) => stripPort(hop.trim()))
    .filter(Boolean)
  for (let i = hops.length - 1; i >= 0; i--) {
    if (!isInternalAddress(hops[i])) return hops[i]
  }
  return hops[0] ?? null
}
