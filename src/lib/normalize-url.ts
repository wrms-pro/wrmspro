/**
 * A website address as people type it, made canonical (tester report issue 19).
 *
 * `www.abc.com` was rejected while `https://www.abc.com` was accepted. A bare
 * domain is what nearly everyone types, so it is accepted and stored with
 * https:// in front.
 *
 * The result is only ever an http(s) URL. Anything else -- `javascript:`,
 * `data:`, `ftp://`, a stray space in the host -- is refused rather than
 * rewritten: a scheme-less input gets https:// prefixed, and `javascript:x`
 * prefixed that way no longer parses as a URL at all.
 *
 * Returns '' for empty input (the field is optional) and null when the value
 * cannot be a website.
 */
export function normalizeWebsiteUrl(input: string): string | null {
  const value = input.trim()
  if (!value) return ''

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value)
  let url: URL
  try {
    url = new URL(hasScheme ? value : `https://${value}`)
  } catch {
    return null
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  // A host with no dot is a typo ("abccom"), not a website.
  if (!url.hostname.includes('.')) return null

  // Keep a bare domain looking like what was typed, without the trailing
  // slash URL adds to an empty path.
  if (url.pathname === '/' && !url.search && !url.hash) return url.origin
  return url.toString()
}

/** The message shown when normalizeWebsiteUrl refuses a value. */
export const WEBSITE_URL_MESSAGE = 'Enter a website like www.example.com or https://example.com'
