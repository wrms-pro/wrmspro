'use client'

import { useEffect, useRef } from 'react'

/**
 * Client-side hook for listening to realtime activity events with interval polling fallback.
 */
export function useRealtimeChannel(
  channel: string,
  onEvent: (event: string, payload: Record<string, unknown>) => void,
  pollingIntervalMs = 20000
) {
  const lastCheckedRef = useRef<Date>(new Date())

  useEffect(() => {
    let active = true

    const checkUpdates = async () => {
      try {
        const res = await fetch(
          `/api/realtime/activity?channel=${encodeURIComponent(channel)}&since=${lastCheckedRef.current.toISOString()}`
        )
        if (!res.ok) return
        const data = await res.json()
        if (data.events && Array.isArray(data.events) && active) {
          for (const ev of data.events) {
            onEvent(ev.event, ev.payload)
          }
          if (data.events.length > 0) {
            lastCheckedRef.current = new Date()
          }
        }
      } catch {
        // Fallback polling network failure ignored
      }
    }

    const interval = setInterval(checkUpdates, pollingIntervalMs)
    return () => {
      active = false
      clearInterval(interval)
    }
  }, [channel, onEvent, pollingIntervalMs])
}
