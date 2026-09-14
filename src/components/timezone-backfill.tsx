'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { adoptBrowserTimezone } from '@/features/settings/Actions/adoptBrowserTimezone'

/**
 * Renders nothing. Mounted by the authenticated layout only when the
 * workshop has no time zone; sends the browser's once, then refreshes so
 * the server re-renders every date in it. See adoptBrowserTimezone.
 */
export function TimezoneBackfill() {
  const router = useRouter()
  const sent = useRef(false)

  useEffect(() => {
    if (sent.current) return
    sent.current = true

    let zone: string | undefined
    try {
      zone = Intl.DateTimeFormat().resolvedOptions().timeZone || undefined
    } catch {
      return
    }
    if (!zone) return

    adoptBrowserTimezone({ timezone: zone })
      .then((result) => {
        if (result.success && result.data?.adopted) router.refresh()
      })
      .catch(() => {
        // Best effort. The next visit tries again.
      })
  }, [router])

  return null
}
