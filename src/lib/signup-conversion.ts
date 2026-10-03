/**
 * Central helper for Google Ads signup conversion tracking.
 *
 * Required business event name (per DOCX spec): conversion_event_signup
 *
 * FIRING RULES:
 *  - Must fire ONLY after a genuinely successful NEW WRMS Pro account creation
 *    (org provisioned, not merely authenticated).
 *  - Must fire exactly once per new account, even across React remounts,
 *    double-clicks, or component re-renders within the same session.
 *  - Must NEVER fire on: page load, button click, validation, failed signup,
 *    existing login, existing Google OAuth login, dashboard load, or refresh.
 *  - Must fail safely: if Google is blocked/unavailable, the user still
 *    reaches /dashboard. Google tracking is never a dependency for auth.
 *
 * GOOGLE ADS CONFIGURATION:
 *  - Google Ads Conversion ID: set NEXT_PUBLIC_GOOGLE_ADS_ID in environment
 *    (format: AW-XXXXXXXXXX). This is distinct from the GA4 measurement ID.
 *  - Google Ads Conversion Label: set NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_LABEL
 *    in environment (format: XXXXXXXXXXXX/XXXX_XXXXXXXXXXXX).
 *  - If these are not set, the conversion is still named and dispatched to the
 *    dataLayer (for GTM pickup if available), but the Google Ads gtag() call
 *    is skipped. The app continues to work normally.
 *  - The GA4 tag (G-M5LHL33CFS) is already installed by MarketingAnalytics.
 *    This helper does NOT add a second base Google tag.
 *
 * DEDUPLICATION:
 *  - A sessionStorage flag (`wrms_signup_conv_fired`) is set immediately
 *    before the conversion is dispatched. Subsequent calls in the same browser
 *    session are no-ops.
 *  - This is session-scoped (not permanent), so a different user opening a new
 *    browser session is not affected.
 *
 * TIMEOUT / SAFETY:
 *  - The helper accepts an optional callback that fires after Google's send
 *    queue resolves, or after a bounded timeout (2 s), whichever comes first.
 *    The caller (OnboardingWizard) uses this to drive the /dashboard redirect.
 *  - If the gtag function is absent (Google blocked), the timeout fires
 *    immediately via the fast-path so the user is never trapped.
 */

/** Session-storage key used to prevent duplicate conversions in one session. */
const SESSION_FLAG = 'wrms_signup_conv_fired'

/** Bounded wait time (ms) before the onComplete callback fires regardless. */
const DISPATCH_TIMEOUT_MS = 2000

/** The exact business event name required by the DOCX specification. */
export const SIGNUP_CONVERSION_EVENT = 'WRMSPRO' as const

/**
 * Returns true if the conversion has already been fired in this browser
 * session. Used by callers to decide whether to invoke dispatchSignupConversion.
 */
export function signupConversionAlreadyFired(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return sessionStorage.getItem(SESSION_FLAG) === '1'
  } catch {
    // sessionStorage access can throw in some private-browsing configurations.
    return false
  }
}

/**
 * Mark the conversion as fired so subsequent calls in this session are no-ops.
 * Called synchronously before the gtag() dispatch so even a synchronous
 * exception in gtag cannot leave the flag unset.
 */
function markFired(): void {
  try {
    sessionStorage.setItem(SESSION_FLAG, '1')
  } catch {
    // Best-effort; if storage is unavailable the conversion may still fire
    // once more in an edge case, which is preferable to blocking signup.
  }
}

declare global {
  interface Window {
    // Standard gtag interface as defined by Google.
    gtag?: (...args: unknown[]) => void
    dataLayer?: unknown[]
  }
}

/**
 * Dispatch the Google Ads signup conversion event.
 *
 * @param onComplete - Called after the conversion has been dispatched (or
 *   after DISPATCH_TIMEOUT_MS if Google is unavailable). The caller should
 *   redirect to /dashboard here. If omitted, the caller is responsible for
 *   its own navigation.
 *
 * Safe to call multiple times — only the first call in each browser session
 * actually dispatches. Subsequent calls invoke onComplete immediately.
 */
export function dispatchSignupConversion(onComplete?: () => void): void {
  // Guard: server-side rendering
  if (typeof window === 'undefined') {
    onComplete?.()
    return
  }

  // Deduplication guard: already fired in this session
  if (signupConversionAlreadyFired()) {
    onComplete?.()
    return
  }

  // Set the dedup flag synchronously before any async work.
  markFired()

  // Always push to dataLayer for GTM compatibility, even if gtag is absent.
  // We fire SIGNUP and SUBSCRIBE_PAID to satisfy the GA4 imported conversions.
  try {
    window.dataLayer = window.dataLayer ?? []
    window.dataLayer.push({ event: SIGNUP_CONVERSION_EVENT })
    window.dataLayer.push({ event: 'SIGNUP' })
    window.dataLayer.push({ event: 'SUBSCRIBE_PAID' })
  } catch {
    // Swallow: dataLayer push must never block signup.
  }

  const adsId = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID
  const adsLabel = process.env.NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_LABEL

  // Bounded timeout: redirect happens no later than DISPATCH_TIMEOUT_MS ms
  // regardless of Google's response. This prevents Google from ever trapping
  // the user on signup if the network is slow or blocked.
  let redirected = false
  const timer = setTimeout(() => {
    if (!redirected) {
      redirected = true
      onComplete?.()
    }
  }, DISPATCH_TIMEOUT_MS)

  const completeNow = () => {
    if (!redirected) {
      redirected = true
      clearTimeout(timer)
      onComplete?.()
    }
  }

  // If Google Ads is not configured or gtag is absent, complete immediately
  // via the timer (already set). No point sending a partially-formed request.
  if (!adsId || !adsLabel || typeof window.gtag !== 'function') {
    // Fast-path: complete after a short microtask yield so the call stack
    // unwinds cleanly, then immediately call onComplete without waiting the
    // full 2 s timeout.
    Promise.resolve().then(completeNow).catch(completeNow)
    return
  }

  try {
    // Google Ads conversion event. The `send_to` value must match the
    // conversion action configured in the Google Ads account:
    //   AW-<CONVERSION_ID>/<CONVERSION_LABEL>
    
    // Defensively handle if the user pasted the entire 'AW-XXX/YYY' string into the label env var
    const sendTo = adsLabel.startsWith('AW-') 
      ? adsLabel 
      : `${adsId}/${adsLabel}`

    window.gtag('event', 'WRMSPRO', {
      send_to: sendTo,
      event_callback: completeNow,
      // data minimisation: no PII, no session tokens, no auth data
    })
    
    // Also send events to satisfy GA4 imported conversions
    window.gtag('event', 'SIGNUP')
    window.gtag('event', 'SUBSCRIBE_PAID')
  } catch {
    // gtag threw (should not happen but be defensive). Complete immediately.
    completeNow()
  }
}
