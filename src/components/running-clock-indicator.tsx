'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Clock, Loader2, Square } from 'lucide-react'
import { toast } from 'sonner'
import { stopMyClock } from '@/features/vehicles/Actions/timeEntryActions'
import { refreshMyOpenClock, useMyOpenClock } from '@/hooks/use-my-open-clock'
import { useNow } from '@/hooks/use-now'
import { serviceRecordHref } from '@/lib/service-record'
import { formatMinutes } from '@/lib/timesheet-time'
import { cn } from '@/lib/utils'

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
 *
 * Two placements share one store: the sidebar footer on a desktop, and a
 * compact pill in the page header on a phone, where the sidebar is a drawer
 * nobody opens mid-job. Both link to the job and both can stop the clock.
 */
export function RunningClockIndicator({ variant = 'full' }: { variant?: 'full' | 'compact' }) {
  const { entry } = useMyOpenClock()
  const pathname = usePathname()
  const now = useNow()
  const [stopping, setStopping] = useState(false)

  // Re-checked on navigation as well as on the timer, so clocking on shows up
  // immediately rather than up to a minute later.
  useEffect(() => {
    void refreshMyOpenClock()
  }, [pathname])

  if (!entry) return null

  const minutes = Math.max(
    0,
    Math.round(((now ?? Date.now()) - new Date(entry.startedAt).getTime()) / 60_000)
  )
  const elapsed = formatMinutes(minutes)
  const job = entry.serviceRecord?.invoiceNumber || entry.serviceRecord?.title || 'a job'
  const href = entry.serviceRecord?.id
    ? serviceRecordHref({ id: entry.serviceRecord.id, vehicleId: entry.serviceRecord.vehicleId })
    : '/work-orders'

  async function stop() {
    setStopping(true)
    try {
      const result = await stopMyClock()
      if (!result.success) {
        toast.error(result.error)
        return
      }
      toast.success(
        result.data
          ? `Clocked off after ${formatMinutes(result.data.workedMinutes)}`
          : 'No clock was running'
      )
      await refreshMyOpenClock()
    } finally {
      setStopping(false)
    }
  }

  const dot = (
    <span className="relative flex h-2 w-2 shrink-0" aria-hidden>
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-60 motion-reduce:animate-none" />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
    </span>
  )

  const stopButton = (
    <button
      type="button"
      onClick={stop}
      disabled={stopping}
      aria-label={`Stop the clock on ${job}`}
      title="Stop clock"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-md text-brand-text transition-colors hover:bg-brand/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
        variant === 'compact' ? 'h-9 w-9' : 'h-7 w-7'
      )}
    >
      {stopping ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
      ) : (
        <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
      )}
    </button>
  )

  if (variant === 'compact') {
    return (
      <div className="flex items-center rounded-md border border-brand/30 bg-brand/10 text-xs text-brand-text">
        <Link
          href={href}
          aria-label={`Clocked on to ${job} — ${elapsed}`}
          className="flex h-9 items-center gap-1.5 pl-2 pr-1 tabular-nums font-medium"
        >
          {dot}
          {elapsed}
        </Link>
        {stopButton}
      </div>
    )
  }

  return (
    <div className="flex items-center gap-1 rounded-md border border-brand/30 bg-brand/10 pr-1 text-xs text-brand-text">
      <Link
        href={href}
        className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 transition-colors hover:text-foreground"
      >
        {dot}
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="truncate">
          Clocked on to {job} — <span className="tabular-nums font-medium">{elapsed}</span>
        </span>
      </Link>
      {stopButton}
    </div>
  )
}
