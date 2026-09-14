'use client'

import { useSyncExternalStore } from 'react'

/**
 * The current time, for "5 minutes ago" labels.
 *
 * `null` on the server and during hydration, a timestamp afterwards, ticking
 * once a minute. Components used to call `Date.now()` in render: the server
 * computed "5m ago", the client a second or two later computed "5m" or "6m",
 * and whenever the minute boundary fell between the two React saw a text
 * mismatch -- which in React 19 is not a warning but a full client re-render
 * of the tree. Rendering nothing until the client's own clock is available
 * makes the two renders identical; the label appears a few milliseconds
 * later and then keeps itself current, which the old code never did.
 */
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | null = null
let current = Date.now()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!timer) {
    timer = setInterval(() => {
      current = Date.now()
      for (const l of listeners) l()
    }, 60_000)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && timer) {
      clearInterval(timer)
      timer = null
    }
  }
}

const getSnapshot = () => current
const getServerSnapshot = () => null

export function useNow(): number | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
