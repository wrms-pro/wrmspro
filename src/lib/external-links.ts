/**
 * Every link that leaves this application.
 *
 * The product site's host was written out longhand at thirty call sites --
 * docs links, release notes, the white-label purchase button, and the license
 * validation endpoint the cron job calls. Changing it meant finding all
 * thirty, and missing one meant a dead link nobody noticed until a customer
 * reported it. Which is what happened: the hardcoded host does not resolve.
 *
 * One constant, one env override, and a named helper per destination, so the
 * next move costs a single line.
 *
 * `NEXT_PUBLIC_` because the marketing and docs links are rendered in client
 * components; the license endpoint is server-only but shares the host.
 */
const SITE_URL = (
  process.env.NEXT_PUBLIC_WRMS_SITE_URL ||
  process.env.NEXT_PUBLIC_WRMS_PRO_COM_URL ||
  // The live product site. The previous default, wrms-pro.com, does not
  // resolve -- not a 404, no DNS at all -- which is why the white-label
  // purchase button appeared to do nothing and why license validation could
  // never reach its endpoint.
  //
  // `www` on purpose: the apex 302s there, and an extra hop on every docs
  // link and every server-side license check is a cost with no upside.
  //
  // Several paths used below are not published on this host yet:
  //   /releases  /subscriptions/white-label  /api/license/validate
  // They resolve to a real 404 on a real site rather than a dead name, which
  // is recoverable; point NEXT_PUBLIC_WRMS_SITE_URL elsewhere if they land
  // on another host.
  'https://www.wrmspro.com.au'
).replace(/\/+$/, '')

/** The product site root, with no trailing slash. */
export function siteUrl(path = ''): string {
  if (!path) return SITE_URL
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`
}

/**
 * A documentation page.
 *
 * The docs are served by this app at /docs (content/docs), so the link is a
 * same-origin path and always resolves -- on the live site, a preview and a
 * self-hosted install alike. Call sites pass the path below /docs
 * (`/workshop/work-orders`) or the full `/docs/...` path; both are accepted.
 *
 * Still typed `string | null` so the call sites that guard on it keep
 * compiling; it no longer returns null.
 */
export function docsUrl(path = ''): string | null {
  const clean = path.startsWith('/') ? path : `/${path}`
  if (clean === '/') return '/docs'
  return clean.startsWith('/docs') ? clean : `/docs${clean}`
}

/**
 * Where the "what's new" link in the update banner and Settings → About point:
 * the changelog in the documentation, unless RELEASE_NOTES_URL overrides it.
 */
export function releaseNotesUrl(): string | null {
  return process.env.RELEASE_NOTES_URL || '/docs/resources/changelog'
}

/** The white-label subscription checkout. */
export function whiteLabelPurchaseUrl(): string {
  return siteUrl('/subscriptions/white-label')
}

/** License validation endpoint, called server-side by the license cron. */
export function licenseValidateUrl(): string {
  return siteUrl('/api/license/validate')
}
