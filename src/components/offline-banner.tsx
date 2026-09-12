'use client'

import { useEffect, useState } from 'react'
import { WifiOff, Wifi } from 'lucide-react'

/**
 * Listens to the browser's online/offline events and shows a persistent banner
 * at the top of the page while the user is offline, then briefly shows a
 * "Back online" confirmation when connectivity is restored.
 */
export function OfflineBanner() {
  const [online, setOnline] = useState(true)
  const [showRestored, setShowRestored] = useState(false)

  useEffect(() => {
    // Initialise from the browser state (avoids a flash on first render)
    setOnline(navigator.onLine)

    const handleOffline = () => setOnline(false)
    const handleOnline = () => {
      setOnline(true)
      setShowRestored(true)
      const t = setTimeout(() => setShowRestored(false), 4000)
      return () => clearTimeout(t)
    }

    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)
    return () => {
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
    }
  }, [])

  if (online && !showRestored) return null

  if (!online) {
    return (
      <div
        role="alert"
        className="sticky top-16 z-50 flex items-center gap-2 bg-destructive/10 border-b border-destructive/20 px-4 py-2.5 text-sm text-destructive-text"
      >
        <WifiOff className="h-4 w-4 shrink-0" />
        <span className="font-medium">You are offline.</span>
        <span className="text-destructive-text/80">Please check your internet connection.</span>
      </div>
    )
  }

  return (
    <div
      role="status"
      className="sticky top-16 z-50 flex items-center gap-2 bg-success/10 border-b border-success/20 px-4 py-2.5 text-sm text-success animate-in fade-in slide-in-from-top-2 duration-300"
    >
      <Wifi className="h-4 w-4 shrink-0" />
      <span className="font-medium">Back online.</span>
    </div>
  )
}
