'use client'

import { useSyncExternalStore } from 'react'
import { getMyOpenTimeEntry } from '@/features/vehicles/Actions/timeEntryActions'

/**
 * The signed-in user's running clock, shared by everything that shows it.
 *
 * The sidebar pill, the phone header pill and a job's clock panel all answer
 * "am I clocked on, and where?". Each asking on its own timer meant three
 * requests a minute and three answers that could disagree for up to a minute
 * after a switch. One store, one poll, and `refreshMyOpenClock()` for the
 * places that have just changed the answer and should not wait for the tick.
 *
 * A failed request leaves the previous answer standing: "could not ask" is not
 * "no clock is running" (see running-clock-indicator.test.tsx).
 */

export type MyOpenClock = {
  id: string
  startedAt: string | Date
  technicianName?: string | null
  serviceRecord: {
    id: string
    title: string | null
    invoiceNumber: string | null
    vehicleId?: string | null
  } | null
}

type State = { entry: MyOpenClock | null; loaded: boolean }

/** A minute matches the resolution of everything else the clock shows. */
const POLL_MS = 60_000
const SERVER_STATE: State = { entry: null, loaded: false }

let state: State = SERVER_STATE
let inflight: Promise<void> | null = null
let timer: ReturnType<typeof setInterval> | null = null
const listeners = new Set<() => void>()

export function refreshMyOpenClock(): Promise<void> {
  if (inflight) return inflight
  inflight = getMyOpenTimeEntry()
    .then((result) => {
      if (!result.success) return
      state = { entry: (result.data ?? null) as MyOpenClock | null, loaded: true }
      for (const listener of listeners) listener()
    })
    .catch(() => {
      // Same as a failed result: keep what we had.
    })
    .finally(() => {
      inflight = null
    })
  return inflight
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (listeners.size === 1) {
    void refreshMyOpenClock()
    timer = setInterval(() => void refreshMyOpenClock(), POLL_MS)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && timer) {
      clearInterval(timer)
      timer = null
    }
  }
}

export function useMyOpenClock(): State {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => SERVER_STATE
  )
}
