/**
 * Application-wide security response headers.
 *
 * The app previously set security headers on exactly one route
 * (`/share/status-report/*`). Everything else -- the authenticated app, the
 * customer portal, every public share link -- was served with none: no
 * Content-Security-Policy anywhere, no global nosniff, no framing protection,
 * no HSTS.
 *
 * Kept in a module rather than inline in next.config.ts so the policy can be
 * tested, since a CSP that is subtly wrong either breaks the application or
 * protects nothing, and neither failure is loud.
 */

/** Headers that are safe to enforce immediately and carry no rollout risk. */
export function baseSecurityHeaders(
  options: { isProduction?: boolean } = {}
): Array<{ key: string; value: string }> {
  const headers = [
    // Stop a browser second-guessing a declared Content-Type. Paired with the
    // upload allowlist, this is what keeps a stored file from being reinterpreted
    // as markup.
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    // Nothing in this application is meant to be framed. CSP frame-ancestors
    // supersedes this header, but it is still honoured by older browsers.
    { key: 'X-Frame-Options', value: 'DENY' },
    // Send the origin cross-site, never the full path: share and portal URLs
    // carry capability tokens in the path, and a Referer would leak them to
    // any third party a customer clicks through to.
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    // The app asks for the camera (barcode scanning) on its own pages only.
    {
      key: 'Permissions-Policy',
      value: 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
    },
  ]

  if (options.isProduction) {
    // Only over HTTPS. Sent in development it would pin localhost to HTTPS in
    // the developer's browser and be awkward to undo.
    headers.push({
      key: 'Strict-Transport-Security',
      value: 'max-age=63072000; includeSubDomains; preload',
    })
  }

  return headers
}

/**
 * The content policy.
 *
 * `'unsafe-inline'` on scripts is not an oversight and not acceptable
 * long-term. The Next.js App Router inlines hydration payloads and bootstrap
 * scripts; removing it requires per-request nonces threaded through the proxy,
 * which is a change that has to be validated against a running application.
 * Shipping this report-only first (see {@link cspHeaderKey}) is what makes that
 * change safe to attempt: the reports say what actually breaks before anything
 * is enforced.
 *
 * Everything else is already as tight as the app allows:
 *  - `object-src 'none'` kills the <object>/<embed> route to plugin content.
 *  - `base-uri 'self'` stops an injected <base> retargeting every relative URL.
 *  - `form-action 'self'` stops an injected form posting credentials offsite.
 *  - `frame-ancestors 'none'` is the clickjacking control.
 */
/**
 * Where images and media may be loaded from directly when the file route
 * redirects to signed storage URLs (STORAGE_SIGNED_REDIRECT). Only the
 * bucket's own hosts -- never a wildcard over the storage provider -- and
 * nothing at all while the redirect is off.
 */
export function storageOrigins(env: Record<string, string | undefined>): string[] {
  if (env.STORAGE_SIGNED_REDIRECT !== 'true' || env.STORAGE_DRIVER?.toLowerCase() !== 's3')
    return []
  if (env.S3_ENDPOINT) {
    try {
      return [new URL(env.S3_ENDPOINT).origin]
    } catch {
      return []
    }
  }
  const bucket = env.S3_BUCKET_NAME
  if (!bucket) return []
  const region = env.S3_REGION || 'us-east-1'
  return [`https://${bucket}.s3.amazonaws.com`, `https://${bucket}.s3.${region}.amazonaws.com`]
}

/**
 * Where the browser may PUT uploads directly (STORAGE_DIRECT_UPLOAD, see
 * api/protected/upload/direct). The same bucket hosts as above, allowed for
 * connect-src only, and nothing while direct upload is off.
 */
export function uploadOrigins(env: Record<string, string | undefined>): string[] {
  if (env.STORAGE_DIRECT_UPLOAD !== 'true') return []
  return storageOrigins({ ...env, STORAGE_SIGNED_REDIRECT: 'true' })
}

export function contentSecurityPolicy(
  options: { posthogHost?: string; storageOrigins?: string[]; uploadOrigins?: string[] } = {}
): string {
  const storage = (options.storageOrigins ?? []).join(' ')
  const uploads = (options.uploadOrigins ?? []).join(' ')
  // The analytics host is configurable per deployment, so the policy has to be
  // built from the same value the client is given rather than hardcoded.
  const analytics = normalizeOrigin(options.posthogHost) ?? 'https://us.i.posthog.com'
  // posthog-js fetches its session-recorder and surveys code from the assets
  // host that pairs with the ingestion host (us.i -> us-assets.i).
  const analyticsAssets = analytics
    .replace('://us.i.', '://us-assets.i.')
    .replace('://eu.i.', '://eu-assets.i.')

  // Cloudflare Turnstile: the sign-in, sign-up and public booking forms load
  // its script and it renders inside an iframe from this origin. The
  // report-only policy flagged both on every sign-in page load; enforcing it
  // as written would have taken the widget -- and with it sign-in -- down.
  const turnstile = 'https://challenges.cloudflare.com'

  // Google Analytics on the marketing pages (components/marketing-analytics).
  // It was loaded but never allowed, so the report-only policy logged it on
  // every page view, and enforcing the policy would have silently dropped it.
  const googleTag = 'https://www.googletagmanager.com'
  const googleAnalytics =
    'https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com'

  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${turnstile} ${analyticsAssets} ${googleTag}`,
    // Tailwind and the Next.js runtime both emit inline style attributes.
    "style-src 'self' 'unsafe-inline'",
    // data: for generated QR codes and embedded logos; blob: for client-side
    // image compression previews before upload.
    `img-src 'self' data: blob: ${googleTag} ${googleAnalytics} ${storage}`.trim(),
    "font-src 'self' data:",
    `media-src 'self' blob: ${storage}`.trim(),
    `connect-src 'self' ${analytics} ${analyticsAssets} ${googleTag} ${googleAnalytics} ${uploads}`.trim(),
    `frame-src ${turnstile}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "worker-src 'self' blob:",
    // Where violations go -- see src/app/api/public/csp-report/route.ts. Both
    // spellings: `report-to` is the current one and needs the
    // Reporting-Endpoints header below; `report-uri` is what older browsers
    // still act on.
    `report-uri ${CSP_REPORT_PATH}`,
    `report-to ${CSP_REPORT_GROUP}`,
  ].join('; ')
}

/** The route CSP violation reports are posted to. */
export const CSP_REPORT_PATH = '/api/public/csp-report'

/** The Reporting API endpoint group name the `report-to` directive names. */
export const CSP_REPORT_GROUP = 'csp'

/** The header that binds CSP_REPORT_GROUP to CSP_REPORT_PATH for `report-to`. */
export function reportingEndpointsHeader(): { key: string; value: string } {
  return { key: 'Reporting-Endpoints', value: `${CSP_REPORT_GROUP}="${CSP_REPORT_PATH}"` }
}

/**
 * Which CSP header to send.
 *
 * Enforcing a policy on an application whose inline-script surface has not been
 * mapped takes the whole product down on a mistake, and a CSP mistake is
 * invisible until a page silently stops working. So this reports by default and
 * enforces only when explicitly switched on, per environment.
 *
 * Rollout: deploy report-only, watch the reports (they arrive as
 * "content security policy violation" warnings in the server log, from
 * /api/public/csp-report) through a full release cycle including PDFs, the
 * portal and share links, fix what they surface, then set CSP_ENFORCE=true.
 *
 * `upgrade-insecure-requests` is not in the policy: it is meaningless in
 * report-only mode (browsers say so on every page) and HSTS already forces
 * HTTPS.
 */
export function cspHeaderKey(enforce: boolean): string {
  return enforce ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only'
}

/** Reduce a configured URL to the scheme+host a CSP source expects. */
function normalizeOrigin(value: string | undefined): string | null {
  if (!value) return null
  try {
    return new URL(value).origin
  } catch {
    return null
  }
}
