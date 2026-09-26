'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { ArrowRightLeft, Clock, Pencil, Play, Plus, Square } from 'lucide-react'
import { toast } from 'sonner'
import { useDateSettings } from '@/components/date-settings-context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { formatTime } from '@/lib/format'
import { TIME_ENTRY_END_REASONS, type TimeEntryEndReason } from '@/lib/labour-time'
import { dayKeyInZone, formatMinutes, resolveTimeZone, stretchMinutes } from '@/lib/timesheet-time'
import { useNow } from '@/hooks/use-now'
import { refreshMyOpenClock, useMyOpenClock } from '@/hooks/use-my-open-clock'
import {
  clockIn,
  clockOut,
  getTimeEntriesForRecord,
} from '@/features/vehicles/Actions/timeEntryActions'
import { SOURCE_LABELS, sourceOf } from '@/features/timesheets/Lib/buildTimesheet'
import {
  TimeEntryDialog,
  type EditableEntry,
} from '@/features/timesheets/Components/TimeEntryDialog'

/**
 * Clocked time on a job: the clock itself, and every stretch recorded against
 * the job.
 *
 * The labour line records what is charged. This records what was spent, and the
 * gap between them is every question in the productivity requirement: how long
 * the job took, how much of that was waiting, whether the day adds up.
 *
 * Stopping the clock does not change the labour line. That is deliberate and
 * worth knowing while reading this: what to charge is a decision someone makes,
 * often differing from the time worked, and a clock that silently rewrote the
 * invoice would be worse than no clock at all. "Add … h as labour" is that
 * decision made explicitly: it adds an ordinary, editable labour line to the
 * unsaved form, and leaves every time entry exactly as it was.
 */

type Entry = {
  id: string
  startedAt: string | Date
  endedAt: string | Date | null
  endReason: string | null
  billableMinutes: number | null
  note: string | null
  technicianName: string | null
  source: string
  adjustedByName: string | null
}

type Summary = {
  workedMinutes: number
  billableMinutes: number
  blockedMinutes: number
  isRunning: boolean
  entryCount: number
  billableHours: number
}

const REASON_LABELS: Record<TimeEntryEndReason, string> = {
  paused: 'Paused',
  break: 'Break',
  'waiting-parts': 'Waiting for parts',
  'waiting-approval': 'Waiting for approval',
  completed: 'Work finished',
  reassigned: 'Handed over',
}

/** A browser that is running as the installed app labels its stretches App. */
function clockSource(): 'app' | 'web' {
  try {
    return window.matchMedia('(display-mode: standalone)').matches ? 'app' : 'web'
  } catch {
    return 'web'
  }
}

export function TimeClockPanel({
  serviceRecordId,
  jobStatus,
  jobLabel,
  onAddLabour,
}: {
  serviceRecordId: string
  jobStatus: string
  /** How the job is named in the correction dialog. */
  jobLabel: string
  /** Adds an unsaved labour line for this many hours. Absent where there is no labour form. */
  onAddLabour?: (hours: number) => void
}) {
  const [entries, setEntries] = useState<Entry[]>([])
  const [summary, setSummary] = useState<Summary | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [reason, setReason] = useState<TimeEntryEndReason>('paused')
  const [editing, setEditing] = useState<EditableEntry | null>(null)
  const [pending, startTransition] = useTransition()
  const { timezone, timeFormat } = useDateSettings()
  const tz = resolveTimeZone(timezone)
  const now = useNow()
  const { entry: myClock } = useMyOpenClock()

  const running = entries.filter((entry) => !entry.endedAt)
  const closed = jobStatus === 'completed' || jobStatus === 'cancelled'
  // My clock is on another job: starting here is a switch, and says so.
  const myClockElsewhere = myClock && myClock.serviceRecord?.id !== serviceRecordId ? myClock : null
  const myClockHere = Boolean(myClock && myClock.serviceRecord?.id === serviceRecordId)

  async function refresh() {
    const result = await getTimeEntriesForRecord(serviceRecordId)
    if (result.success && result.data) {
      setEntries(result.data.entries as Entry[])
      setSummary(result.data.summary)
      setCanEdit(result.data.canEditTimesheets)
    }
  }

  useEffect(() => {
    void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serviceRecordId])

  const minutesOf = (entry: Entry) =>
    stretchMinutes(
      new Date(entry.startedAt),
      entry.endedAt ? new Date(entry.endedAt) : new Date(now ?? Date.now())
    )

  function start(switchJobs: boolean) {
    startTransition(async () => {
      const result = await clockIn({ serviceRecordId, switch: switchJobs, source: clockSource() })
      if (!result.success || !result.data) {
        // The action says where the other clock is when it can. Showing that
        // verbatim is the whole point -- "already clocked on" without saying
        // where sends someone hunting through jobs.
        toast.error(result.error)
        return
      }
      toast.success(
        result.data.alreadyRunning
          ? 'Your clock is already running on this job'
          : result.data.switchedFrom
            ? `Switched here${result.data.switchedFrom.job ? ` from ${result.data.switchedFrom.job}` : ''}`
            : 'Clocked on'
      )
      await Promise.all([refresh(), refreshMyOpenClock()])
    })
  }

  function stop(entry: Entry) {
    startTransition(async () => {
      const result = await clockOut({ timeEntryId: entry.id, reason })
      if (!result.success) {
        toast.error(result.error)
        return
      }
      toast.success(`Clocked off after ${formatMinutes(minutesOf(entry))}`)
      await Promise.all([refresh(), refreshMyOpenClock()])
    })
  }

  function addLabour() {
    if (!onAddLabour || !summary) return
    onAddLabour(summary.billableHours)
    toast.success(`Added ${summary.billableHours} h of labor. Save the job to keep it.`)
  }

  const timeLabel = (value: string | Date) => {
    const date = new Date(value)
    const today = dayKeyInZone(new Date(now ?? Date.now()), tz)
    const day = dayKeyInZone(date, tz)
    return day === today
      ? formatTime(date, timeFormat, tz)
      : `${day} ${formatTime(date, timeFormat, tz)}`
  }

  return (
    <div className="rounded-lg border p-3">
      <div className="mb-2 flex items-center gap-2">
        <Clock className="h-4 w-4 text-muted-foreground" aria-hidden />
        <h3 className="text-sm font-medium">Clocked time</h3>
        {summary && summary.entryCount > 0 && (
          <span className="ml-auto text-sm tabular-nums text-muted-foreground">
            {formatMinutes(summary.workedMinutes)} clocked
          </span>
        )}
      </div>

      <div className="space-y-2">
        {running.map((entry) => (
          <div key={entry.id} className="space-y-2" aria-live="polite">
            <p className="text-sm">
              <span className="font-medium">{entry.technicianName ?? 'Someone'}</span> has been on
              this job for{' '}
              <span className="tabular-nums font-medium">{formatMinutes(minutesOf(entry))}</span>.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex-1">
                <Label htmlFor={`clock-off-reason-${entry.id}`} className="sr-only">
                  Reason for stopping
                </Label>
                <Select
                  value={reason}
                  onValueChange={(value) => setReason(value as TimeEntryEndReason)}
                >
                  <SelectTrigger id={`clock-off-reason-${entry.id}`}>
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
              <Button
                type="button"
                onClick={() => stop(entry)}
                disabled={pending}
                variant="secondary"
              >
                <Square className="mr-2 h-4 w-4" aria-hidden />
                Clock off
              </Button>
            </div>
          </div>
        ))}

        {!myClockHere &&
          (myClockElsewhere ? (
            <div className="space-y-1.5 rounded-md border border-brand/30 bg-brand/5 p-2">
              <p className="text-xs">
                Your clock is running on{' '}
                <span className="font-medium">
                  {myClockElsewhere.serviceRecord?.invoiceNumber ||
                    myClockElsewhere.serviceRecord?.title ||
                    'another job'}
                </span>
                . Switching stops it there and starts it here.
              </p>
              <Button
                type="button"
                onClick={() => start(true)}
                disabled={pending || closed}
                className="w-full sm:w-auto"
              >
                <ArrowRightLeft className="mr-2 h-4 w-4" aria-hidden />
                Switch to this job
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              onClick={() => start(false)}
              disabled={pending || closed}
              className="w-full sm:w-auto"
            >
              <Play className="mr-2 h-4 w-4" aria-hidden />
              Clock on
            </Button>
          ))}

        {closed && running.length === 0 && (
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
          <ul className="mt-1 max-h-64 space-y-1.5 overflow-y-auto border-t pt-2 text-xs">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {entry.technicianName ?? 'Unassigned'}
                    <Badge
                      variant={entry.source === 'manual' ? 'secondary' : 'outline'}
                      className="ml-1.5 px-1.5 py-0 text-[10px]"
                    >
                      {SOURCE_LABELS[sourceOf(entry.source)]}
                    </Badge>
                  </p>
                  <p className="tabular-nums text-muted-foreground">
                    {timeLabel(entry.startedAt)} –{' '}
                    {entry.endedAt ? timeLabel(entry.endedAt) : 'running'}
                    {entry.endReason &&
                      ` · ${REASON_LABELS[entry.endReason as TimeEntryEndReason] ?? entry.endReason}`}
                  </p>
                  {entry.adjustedByName && (
                    <p className="text-muted-foreground">Adjusted by {entry.adjustedByName}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span
                    className={`tabular-nums ${entry.endedAt ? '' : 'font-medium text-brand-text'}`}
                  >
                    {formatMinutes(minutesOf(entry))}
                  </span>
                  {canEdit && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Correct ${entry.technicianName ?? 'this'} entry`}
                      onClick={() =>
                        setEditing({
                          id: entry.id,
                          technicianName: entry.technicianName ?? 'Unassigned',
                          jobLabel,
                          startedAt: entry.startedAt,
                          endedAt: entry.endedAt,
                          note: entry.note,
                        })
                      }
                    >
                      <Pencil aria-hidden />
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {entries.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
            {onAddLabour && summary && summary.billableMinutes > 0 ? (
              <Button type="button" size="sm" variant="outline" onClick={addLabour}>
                <Plus className="h-3.5 w-3.5" aria-hidden />
                Add {summary.billableHours} h as labor
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">
                {running.length > 0 ? 'Stop the clock to bill its time.' : ''}
              </span>
            )}
            {canEdit && (
              <Link
                href="/timesheets"
                className="text-xs text-brand-text underline-offset-4 hover:underline"
              >
                Timesheets
              </Link>
            )}
          </div>
        )}
      </div>

      {/* The correction dialog is portalled, but React events still bubble to
          the job's form around this panel. Stopped here so typing in it does
          not mark the job as having unsaved changes. */}
      <div
        onInput={(event) => event.stopPropagation()}
        onChange={(event) => event.stopPropagation()}
      >
        {editing && (
          <TimeEntryDialog
            mode="edit"
            open
            onOpenChange={(open) => !open && setEditing(null)}
            timeZone={tz}
            entry={editing}
            onSaved={() => {
              void refresh()
              void refreshMyOpenClock()
            }}
          />
        )}
      </div>
    </div>
  )
}
