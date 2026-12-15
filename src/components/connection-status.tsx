'use client'

import { useEffect, useState } from 'react'
import { CloudOff, RefreshCw, Wifi } from 'lucide-react'
import { useTranslations } from 'next-intl'
import {
  OFFLINE_QUEUE_EVENT,
  type OfflineQueueSummary,
  replayOfflineQueue,
  summarizeQueue,
} from '@/lib/offline-queue'

/**
 * Tells the operator the moment the connection drops, and again when it comes
 * back.
 *
 * Without this the first sign of trouble is a save that hangs and then fails
 * with a generic error, long after the network actually went -- and by then
 * the operator has usually retyped something or given up on a work order.
 *
 * Deliberately outside {@link BannerSlotProvider}. That slot shows one banner
 * at a time by priority, and it is the right model for notices that compete
 * for attention; being offline is not a notice, it is a change in what the
 * app can currently do, and it must not be suppressed because a broadcast or
 * a demo strip happens to outrank it. It is fixed to the viewport for the same
 * reason: it appears and disappears constantly, and must not reflow the page
 * under someone's cursor each time.
 *
 * `navigator.onLine` only reports whether a network interface exists, not
 * whether the internet is reachable -- a captive portal still reads as online.
 * The events are still the right signal for the case this exists for (wifi
 * dropped, cable pulled), and claiming more certainty than that would mean
 * polling something, which is its own cost.
 */
export function ConnectionStatus() {
  const t = useTranslations('common.connection')
  // Assume online until told otherwise: the server render knows nothing about
  // the client's network, and flashing an offline bar during hydration would
  // be its own bug.
  const [online, setOnline] = useState(true)
  const [showRestored, setShowRestored] = useState(false)
  const [queue, setQueue] = useState<OfflineQueueSummary>({
    total: 0,
    pending: 0,
    parked: 0,
    items: [],
  })

  useEffect(() => {
    setQueue(summarizeQueue())

    const goOffline = () => {
      setOnline(false)
      setShowRestored(false)
    }
    const goOnline = () => {
      setOnline(true)
      setShowRestored(true)
      void replayOfflineQueue().then(setQueue)
    }
    const onQueueChange = (e: Event) => {
      const detail = (e as CustomEvent<OfflineQueueSummary>).detail
      setQueue(detail ?? summarizeQueue())
    }

    // Catch a load that already happened offline.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) setOnline(false)

    window.addEventListener('offline', goOffline)
    window.addEventListener('online', goOnline)
    window.addEventListener(OFFLINE_QUEUE_EVENT, onQueueChange)
    return () => {
      window.removeEventListener('offline', goOffline)
      window.removeEventListener('online', goOnline)
      window.removeEventListener(OFFLINE_QUEUE_EVENT, onQueueChange)
    }
  }, [])

  // The "back online" confirmation is an acknowledgement, not a state -- it
  // says the last few minutes of failures have an explanation and are over.
  useEffect(() => {
    if (!showRestored) return
    const timer = setTimeout(() => setShowRestored(false), 4000)
    return () => clearTimeout(timer)
  }, [showRestored])

  const hasQueuedItems = queue.total > 0
  if (online && !showRestored && !hasQueuedItems) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center gap-2 px-4 pt-3"
    >
      {(!online || showRestored) && (
        <div
          className={
            online
              ? 'pointer-events-auto flex items-center gap-2 rounded-full border border-success/30 bg-success/10 px-4 py-2 text-sm font-medium text-success shadow-lg backdrop-blur'
              : 'pointer-events-auto flex items-center gap-2 rounded-full border border-warning/30 bg-warning/10 px-4 py-2 text-sm font-medium text-warning shadow-lg backdrop-blur'
          }
        >
          {online ? (
            <Wifi className="h-4 w-4 shrink-0" />
          ) : (
            <CloudOff className="h-4 w-4 shrink-0" />
          )}
          <span>{online ? t('restored') : t('offline')}</span>
        </div>
      )}
      {hasQueuedItems && (
        <button
          type="button"
          onClick={() => void replayOfflineQueue(undefined, { includeParked: true }).then(setQueue)}
          className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-700 shadow-lg backdrop-blur hover:bg-amber-500/25 dark:text-amber-300"
          data-testid="pending-sync-badge"
        >
          <RefreshCw className="h-3.5 w-3.5 shrink-0" />
          <span>pending sync ({queue.total})</span>
        </button>
      )}
    </div>
  )
}
