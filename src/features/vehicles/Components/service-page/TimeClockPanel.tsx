'use client'

import { useEffect, useState, useTransition } from 'react'
import { Clock, Play, Square } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { TIME_ENTRY_END_REASONS, type TimeEntryEndReason } from '@/lib/labour-time'
import {
  clockIn,
  clockOut,
  getTimeEntriesForRecord,
} from '@/features/vehicles/Actions/timeEntryActions'

/**
 * Clocking on and off a job.
 *
 * The labour line records what is charged. This records what was spent, and the
 * gap between them is every question in the productivity requirement: how long
 * the job took, how much of that was waiting, whether the day adds up.
 *
 * Stopping the clock does not change the labour line. That is deliberate and
 * worth knowing while reading this: what to charge is a decision someone makes,
 * often differing from the time worked, and a clock that silently rewrote the
 * invoice would be worse than no clock at all.
 */

type Entry = {
  id: string
  startedAt: string | Date
  endedAt: string | Date | null
  endReason: string | null
  billableMinutes: number | null
  technicianName: string | null
}

type Summary = {
  workedMinutes: number
  billableMinutes: number
  blockedMinutes: number
  isRunning: boolean
  entryCount: number
  billableHours: number
}

/** `1h 25m`, or `25m` under the hour. Never `0h 25m`. */
function formatMinutes(total: number): string {
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  if (hours === 0) return `${minutes}m`
  return `${hours}h ${minutes}m`
}

const REASON_LABELS: Record<TimeEntryEndReason, string> = {
  paused: 'Paused',
  break: 'Break',
  'waiting-parts': 'Waiting for parts',
  'waiting-approval': 'Waiting for approval',
  completed: 'Work finished',
  reassigned: 'Handed over',
}

export function TimeClockPanel({
  serviceRecordId,
  jobStatus,
}: {
  serviceRecordId: string
  jobStatus: string
}) {
  const [entries, setEntries] = useState<Entry[]>([])
  const [summary, setSummary] = useState<Summary | null>(null)
  const [reason, setReason] = useState<TimeEntryEndReason>('paused')
  const [tick, setTick] = useState(0)
  const [pending, startTransition] = useTransition()

  const running = entries.find((entry) => !entry.endedAt)
  const closed = jobStatus === 'completed' || jobStatus === 'cancelled'

  async function refresh() {
    const result = await getTimeEntriesForRecord(serviceRecordId)
    if (result.success && result.data) {
      setEntries(result.data.entries as Entry[])
      setSummary(result.data.summary)
    }
  }

  useEffect(() => {
    void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serviceRecordId])

  // A running clock has to look like it is running. One second would be a
  // stopwatch nobody asked for; a minute matches the resolution everything
  // else here is measured in.
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setTick((t) => t + 1), 60_000)
    return () => clearInterval(timer)
  }, [running])

  const elapsed = running
    ? Math.max(0, Math.round((Date.now() - new Date(running.startedAt).getTime()) / 60_000))
    : 0
  // Referenced so the minute timer actually redraws the elapsed figure.
  void tick

  function start() {
    startTransition(async () => {
      const result = await clockIn({ serviceRecordId })
      if (!result.success) {
        // The action says where the other clock is when it can. Showing that
        // verbatim is the whole point -- "already clocked on" without saying
        // where sends someone hunting through jobs.
        toast.error(result.error)
        return
      }
      toast.success('Clocked on')
      await refresh()
    })
  }

  function stop() {
    if (!running) return
    startTransition(async () => {
      const result = await clockOut({ timeEntryId: running.id, reason })
      if (!result.success) {
        toast.error(result.error)
        return
      }
      toast.success(`Clocked off after ${formatMinutes(elapsed)}`)
      await refresh()
    })
  }

  return (
    <div className="rounded-lg border p-3">
      <div className="mb-2 flex items-center gap-2">
        <Clock className="h-4 w-4 text-muted-foreground" aria-hidden />
        <h3 className="text-sm font-medium">Time on this job</h3>
        {summary && summary.entryCount > 0 && (
          <span className="ml-auto text-sm tabular-nums text-muted-foreground">
            {formatMinutes(summary.workedMinutes)} worked
          </span>
        )}
      </div>

      <div className="space-y-2">
        {running ? (
          <>
            <p className="text-sm" aria-live="polite">
              <span className="font-medium">{running.technicianName ?? 'Someone'}</span> has been on
              this job for{' '}
              <span className="tabular-nums font-medium">{formatMinutes(elapsed)}</span>.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex-1">
                <Label htmlFor="clock-off-reason" className="sr-only">
                  Reason for stopping
                </Label>
                <Select
                  value={reason}
                  onValueChange={(value) => setReason(value as TimeEntryEndReason)}
                >
                  <SelectTrigger id="clock-off-reason">
                    <SelectValue placeholder="Why are you stopping?" />
                  </SelectTrigger>
                  <SelectContent>
                    {TIME_ENTRY_END_REASONS.map((value) => (
                      <SelectItem key={value} value={value}>
                        {REASON_LABELS[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={stop} disabled={pending} variant="secondary">
                <Square className="mr-2 h-4 w-4" aria-hidden />
                Clock off
              </Button>
            </div>
          </>
        ) : (
          <Button onClick={start} disabled={pending || closed} className="w-full sm:w-auto">
            <Play className="mr-2 h-4 w-4" aria-hidden />
            Clock on
          </Button>
        )}

        {closed && !running && (
          <p className="text-xs text-muted-foreground">
            This job is {jobStatus}. Reopen it to record more time.
          </p>
        )}

        {summary && summary.blockedMinutes > 0 && (
          <p className="text-xs text-muted-foreground">
            {formatMinutes(summary.blockedMinutes)} of that was waiting on parts or approval.
          </p>
        )}

        {entries.length > 0 && (
          <ul className="mt-1 space-y-1 border-t pt-2 text-xs text-muted-foreground">
            {entries.slice(0, 5).map((entry) => (
              <li key={entry.id} className="flex items-baseline justify-between gap-2">
                <span className="truncate">
                  {entry.technicianName ?? 'Unassigned'}
                  {entry.endReason && ` — ${REASON_LABELS[entry.endReason as TimeEntryEndReason] ?? entry.endReason}`}
                </span>
                <span className="tabular-nums whitespace-nowrap">
                  {entry.endedAt
                    ? formatMinutes(
                        Math.round(
                          (new Date(entry.endedAt).getTime() -
                            new Date(entry.startedAt).getTime()) /
                            60_000
                        )
                      )
                    : 'running'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
