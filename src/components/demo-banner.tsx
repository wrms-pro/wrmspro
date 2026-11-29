'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { X, ArrowRight } from 'lucide-react'
import { BANNER_PRIORITY, useBannerSlot } from './banner-slot'

/**
 * Slim, dismissible demo notice for the live demo environment.
 */
export function DemoBanner({ isDemo: isDemoProp }: { isDemo: boolean }) {
  const [dismissed, setDismissed] = useState(false)
  const [isDemoActive, setIsDemoActive] = useState(isDemoProp)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const isDismissed = sessionStorage.getItem('wrmspro_demo_banner_dismissed')
      if (isDismissed === 'true') {
        setDismissed(true)
      }
      if (!isDemoProp && document.cookie.includes('wrms_demo_active=true')) {
        setIsDemoActive(true)
      }
    }
  }, [isDemoProp])

  const effectiveDemo = isDemoProp || isDemoActive
  const mine = useBannerSlot('demo', BANNER_PRIORITY.demo, effectiveDemo)

  const handleDismiss = () => {
    setDismissed(true)
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('wrmspro_demo_banner_dismissed', 'true')
    }
  }

  if (!effectiveDemo || !mine || dismissed) return null

  return (
    <aside
      aria-label="Demo environment notice"
      className="relative flex items-center justify-center bg-amber-500/15 border-b border-amber-500/30 text-amber-950 dark:text-amber-200 text-xs font-medium py-1 px-8 text-center transition-all z-30"
    >
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span>
          Demo mode — data resets periodically. Outgoing email, SMS and external integrations are
          disabled.
        </span>
        <Link
          href="/auth/sign-up"
          className="inline-flex items-center gap-1 rounded bg-amber-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-amber-700 transition-colors shadow-xs"
        >
          Start 14-Day Free Trial
          <ArrowRight className="size-3" />
        </Link>
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        className="absolute right-2 p-1 text-amber-950/60 hover:text-amber-950 dark:text-amber-200/60 dark:hover:text-amber-200 transition-colors cursor-pointer"
        aria-label="Dismiss demo banner"
      >
        <X className="size-3.5" />
      </button>
    </aside>
  )
}
