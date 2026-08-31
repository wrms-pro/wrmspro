'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Clock } from 'lucide-react'
import { getMyOpenTimeEntry } from '@/features/vehicles/Actions/timeEntryActions'

/**
 * "You are still clocked on."
 *
 * A forgotten clock is the failure every time-tracking system has. Nobody means
 * to leave one running overnight; they get called to another car, or they go
 * home. The entry then reads as eleven hours of work on a job that took forty
 * minutes.
 *
 * The money is already safe -- `billableMinutesOf` excludes a running entry, so
 * a forgotten clock cannot reach an invoice. What it corrupts is the
 * productivity figures, which is the whole reason the table exists. So this is
 * not a safety net; it is the thing that stops the data being worth less than
 * it should be.
 *
 * Deliberately not a banner. Banners take turns -- an incident, a demo notice,
 * a lapsing licence -- and a running clock is not a notice competing for
 * attention, it is state that should be true on the screen the whole time it is
 * true in the database.
 */

/** How long between checks. A minute matches the resolution of everything else. */
const POLL_MS = 60_000

type OpenEntry = {
  id: string
  startedAt: string | Date
  serviceRecord: { id: string; title: string | null; invoiceNumber: string | null } | null
}

export function RunningClockIndicator() {
  const [entry, setEntry] = useState<OpenEntry | null>(null)
  const pathname = usePathname()

  useEffect(() => {
    let cancelled = false

    async function check() {
      const result = await getMyOpenTimeEntry()
      // A failure here means "could not ask", not "no clock is running". Leaving
      // the previous answer on screen is the honest response; clearing it would
      // tell the mechanic they had clocked off when nobody knows.
      if (!cancelled && result.success) setEntry((result.data ?? null) as OpenEntry | null)
    }

    void check()
    const timer = setInterval(check, POLL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
    // Re-checked on navigation as well as on the timer, so clocking on shows up
    // immediately rather than up to a minute later.
  }, [pathname])

  if (!entry) return null

  const minutes = Math.max(
    0,
    Math.round((Date.now() - new Date(entry.startedAt).getTime()) / 60_000)
  )
  const hours = Math.floor(minutes / 60)
  const elapsed = hours === 0 ? `${minutes}m` : `${hours}h ${minutes % 60}m`
  const job = entry.serviceRecord?.invoiceNumber || entry.serviceRecord?.title || 'a job'

  return (
    <Link
      href={
        entry.serviceRecord?.id ? `/work-orders?job=${entry.serviceRecord.id}` : '/work-orders'
      }
      className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/10 px-2 py-1.5 text-xs text-primary transition-colors hover:bg-primary/15"
    >
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden>
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-60 motion-reduce:animate-none" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
      </span>
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="truncate">
        Clocked on to {job} — <span className="tabular-nums font-medium">{elapsed}</span>
      </span>
    </Link>
  )
}
