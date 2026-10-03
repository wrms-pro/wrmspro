'use client'

import Script from 'next/script'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { isMarketingPath } from '@/lib/public-cache'

const GA_ID = 'G-M5LHL33CFS'

/**
 * Google Ads Conversion ID.
 *
 * Format: AW-XXXXXXXXXX
 *
 * Must be set in the deployment environment as NEXT_PUBLIC_GOOGLE_ADS_ID.
 * When absent, the GA4 tag continues to function; Google Ads conversion
 * measurement will not be active until this value is supplied.
 *
 * The matching Conversion Label must be set as
 * NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_LABEL (used by lib/signup-conversion.ts
 * when firing conversion_event_signup after new account creation).
 */
const GOOGLE_ADS_ID = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID ?? ''

/** Where Google Analytics may run: the marketing site, and sign-up (conversions). */
export function analyticsAllowed(pathname: string | null): boolean {
  return isMarketingPath(pathname) || pathname === '/auth/sign-up' || pathname === '/onboarding'
}

/**
 * Google Analytics + Google Ads global tag, on the marketing site only.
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
 *
 * When NEXT_PUBLIC_GOOGLE_ADS_ID is configured, a gtag('config', adsId) call
 * is appended to the same init block so both GA4 and Google Ads share one
 * gtag.js script load.  No second <Script> tag is added.
 * The conversion event itself (conversion_event_signup) is fired from
 * OnboardingWizard via lib/signup-conversion.ts — not from here.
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

  // Build the Google Ads config line only when an Ads ID is provided.
  // Data minimisation: no send_page_view for Ads (GA4 already handles that).
  const adsConfigLine = GOOGLE_ADS_ID
    ? `gtag('config', '${GOOGLE_ADS_ID}', { send_page_view: false });`
    : ''

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
        strategy="afterInteractive"
      />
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
            ${adsConfigLine}
          `,
        }}
      />
    </>
  )
}
