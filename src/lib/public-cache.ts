/**
 * The public marketing pages, and how the edge may cache them.
 *
 * Measured before this existed: the landing page answered in 0.8-2.4 s, every
 * hit a CloudFront miss, because the root layout reads request headers and the
 * app router therefore renders every route on demand and stamps it
 * `private, no-cache, no-store`. A marketing page has no per-visitor state --
 * no session, no cookie, no translations beyond the shared chrome -- so that
 * was a Lambda invocation and a database round trip spent producing the same
 * bytes for everyone.
 *
 * Next fills in its own Cache-Control only when none is set
 * (`sendRenderResult` in next/dist/server/send-payload.js), so the header
 * declared in next.config.ts for these paths is what reaches CloudFront.
 * Amplify Hosting honours `s-maxage` and `stale-while-revalidate`.
 *
 * The list is shared with the locale resolver: a cached page must not depend
 * on the requester's `locale` cookie, or whoever warmed the cache would choose
 * the language for everyone behind them. These pages are written in English,
 * so they are served as English.
 *
 * Deliberately not here: /auth (reads the session), /portal and /share
 * (per-workshop, tokenised), /onboarding, /book/[orgId] (per-workshop
 * availability).
 */
export const MARKETING_PATHS = [
  '/',
  '/use-cases',
  '/pricing',
  '/blog',
  '/terms',
  '/privacy',
  '/contact',
] as const

/** Matcher sources for next.config `headers()`; `/blog/:path*` covers posts. */
export const MARKETING_HEADER_SOURCES = [
  '/',
  '/use-cases',
  '/use-cases/:path*',
  '/pricing',
  '/blog',
  '/blog/:path*',
  '/terms',
  '/privacy',
  '/contact',
  '/docs',
  '/docs/:path*',
] as const

/**
 * Five minutes fresh at the edge, then a day of serving the stale copy while
 * one request refreshes it. A content change therefore shows within five
 * minutes, and a Lambda cold start is never on a visitor's critical path
 * more than once per edge location per day.
 */
export const MARKETING_CACHE_CONTROL = 'public, s-maxage=300, stale-while-revalidate=86400'

export function isMarketingPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  if (pathname === '/') return true
  return MARKETING_PATHS.some(
    (root) => root !== '/' && (pathname === root || pathname.startsWith(`${root}/`))
  )
}
