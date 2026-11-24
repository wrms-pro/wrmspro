/** Site-wide constants for the WRMS Pro documentation at /docs. */
export const siteName = 'WRMS Pro Documentation'
export const productName = 'WRMS Pro'
export const docsVersion = 'v1.1'

/**
 * The public origin the docs are served from. The same app serves the product
 * and /docs, so this is the app's own URL.
 */
export const siteUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.wrmspro.com.au').replace(
  /\/$/,
  ''
)

export const productWebsite = siteUrl
export const appSignIn = `${siteUrl}/auth/sign-in`

export function absoluteUrl(path: string): string {
  return `${siteUrl}${path.startsWith('/') ? path : `/${path}`}`
}
