'use client'

import Script from 'next/script'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { isMarketingPath } from '@/lib/public-cache'

const GA_ID = 'G-M5LHL33CFS'

/** Where Google Analytics may run: the marketing site, and sign-up (conversions). */
export function analyticsAllowed(pathname: string | null): boolean {
  return isMarketingPath(pathname) || pathname === '/auth/sign-up'
}

/**
 * Google Analytics, on the marketing site only.
 *
 * The tag used to sit in the root layout and run on every page: the signed-in
 * app (customer and vehicle URLs) and the public share links, whose URLs are
 * the secret -- `/share/invoice/<org>/<token>` is all anyone needs to read a
 * customer's invoice -- and GA sends the full page URL to Google.
 *
 * Gated client-side because the root layout deliberately never reads the
 * request (it would break edge caching of the marketing pages). Once loaded,
 * the script stays loaded across client navigations, so leaving the allowed
 * pages sets Google's documented opt-out flag, which stops every further hit.
 * Query strings are never reported: sign-up can carry an invitation token.
 */
export function MarketingAnalytics() {
  const pathname = usePathname()
  const allowed = analyticsAllowed(pathname)
  const [load, setLoad] = useState(false)

  useEffect(() => {
    const w = window as unknown as Record<string, unknown> & { gtag?: (...args: unknown[]) => void }
    w[`ga-disable-${GA_ID}`] = !allowed
    if (!allowed) return
    setLoad(true)
    w.gtag?.('set', { page_location: `${window.location.origin}${pathname}` })
  }, [allowed, pathname])

  if (!load) return null
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
      <Script
        id="google-analytics"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{
          __html: `
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            window.gtag = gtag;
            gtag('js', new Date());
            gtag('config', '${GA_ID}', { page_location: window.location.origin + window.location.pathname });
          `,
        }}
      />
    </>
  )
}
