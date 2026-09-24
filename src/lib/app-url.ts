/**
 * An absolute URL on this application, built from the configured public
 * origin rather than from the incoming request.
 *
 * Behind Amplify the request a route handler sees is addressed to the Lambda's
 * own host, so `new URL('/settings/account', request.url)` produced
 * `https://localhost:3000/settings/account` -- verified against production:
 * every email-change confirmation link ended on localhost (tester report issue
 * 13). NEXT_PUBLIC_APP_URL is also configured with a trailing slash, which
 * string concatenation turned into `//api/...`.
 */
export function appUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/+$/, '')
  return `${base}${path.startsWith('/') ? path : `/${path}`}`
}
