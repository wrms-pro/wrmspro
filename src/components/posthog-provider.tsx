// PostHog analytics — active in cloud mode and on the public demo instance.
// Self-hosted instances never load or initialize PostHog.
'use client'

import { useEffect } from 'react'

/**
 * Loads and initialises PostHog when analytics is on.
 *
 * The library is imported here, inside the effect, rather than at the top of
 * the module. A static import put posthog-js (~150 KB minified) into the
 * shared client bundle of every page -- the marketing landing page and the
 * sign-in form included -- and on a self-hosted install it was downloaded,
 * parsed and never initialised. Nothing in the app reads the PostHog React
 * context, so there is no provider to render either; the SDK's global is all
 * the tracking code needs.
 */
export function PostHogProvider({
  enabled,
  posthogKey,
  posthogHost,
  children,
}: {
  enabled: boolean
  posthogKey?: string
  posthogHost?: string
  children: React.ReactNode
}) {
  useEffect(() => {
    if (!enabled || !posthogKey) return
    let cancelled = false
    import('posthog-js').then(({ default: posthog }) => {
      if (cancelled) return
      posthog.init(posthogKey, {
        api_host: posthogHost || 'https://us.i.posthog.com',
        person_profiles: 'identified_only',
        capture_pageview: 'history_change',
        capture_pageleave: true,
      })
    })
    return () => {
      cancelled = true
    }
  }, [enabled, posthogKey, posthogHost])

  return <>{children}</>
}
