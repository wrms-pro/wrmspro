'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import {
  AlertTriangle,
  CalendarRange,
  Clock,
  Download,
  Loader2,
  Plus,
  Square,
  Timer,
  Users,
  UserX,
} from 'lucide-react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/confirm-dialog'
import { useDateSettings } from '@/components/date-settings-context'
import { Button } from '@/components/ui/button'
import { DateInput } from '@/components/ui/date-input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useNow } from '@/hooks/use-now'
import { refreshMyOpenClock } from '@/hooks/use-my-open-clock'
import {
  type DayKey,
  dayKeyInZone,
  formatMinutes,
  MAX_GRID_DAYS,
  TIMESHEET_PRESETS,
  type TimesheetPreset,
  validateRange,
} from '@/lib/timesheet-time'
import { cn } from '@/lib/utils'
import {
  deleteTimeEntry,
  exportTimesheetCsv,
  type getTimesheet,
  stopTimeEntry,
} from '../Actions/timesheetActions'
import { formatDayKey } from './format-day'
import { TimeEntryDialog, type EditableEntry } from './TimeEntryDialog'
import { TimesheetEntries, type TimesheetEntry } from './TimesheetEntries'
import { TimesheetGrid } from './TimesheetGrid'

type TimesheetData = NonNullable<Awaited<ReturnType<typeof getTimesheet>>['data']>

const PRESET_LABELS: Record<TimesheetPreset, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  'this-week': 'This week',
  'last-week': 'Last week',
  'this-month': 'This month',
  'last-month': 'Last month',
}

/**
 * Business → Timesheets.
 *
 * Everything shown is computed on the server in the workshop's time zone; this
 * component lays it out and turns clicks into URL changes and corrections.
 * After any change the server component is refreshed rather than patched
 * locally, so the grid, the totals and the list can never disagree with each
 * other or with the database.
 */
export function TimesheetsClient({ data, openAdd }: { data: TimesheetData; openAdd: boolean }) {
  const router = useRouter()
  const pathname = usePathname()
  const locale = useLocale()
  const confirm = useConfirm()
  const { timeFormat } = useDateSettings()
  const now = useNow()
  const [navigating, startNavigation] = useTransition()
  const [addOpen, setAddOpen] = useState(false)
  const [editing, setEditing] = useState<EditableEntry | null>(null)
  const [exporting, setExporting] = useState(false)

  const { view, technicians } = data
  const tz = view.timeZone
  const today = useMemo(() => dayKeyInZone(new Date(data.now), tz), [data.now, tz])
  const activeTechnicians = technicians.filter((t) => t.isActive)
  const hasTechnicians = technicians.length > 0
  const hasEntries = view.groups.length > 0

  // Quick Add arrives as ?add=1. Open once, then drop the parameter so a
  // reload or a back-navigation does not open it again.
  useEffect(() => {
    if (!openAdd) return
    if (data.canEdit) setAddOpen(true)
    else
      toast.error('Your role cannot add time entries. Ask an owner or admin for Timesheets → Edit.')
    const params = new URLSearchParams(window.location.search)
    params.delete('add')
    router.replace(`${pathname}${params.size ? `?${params}` : ''}`, { scroll: false })
  }, [openAdd, data.canEdit, pathname, router])

  function navigate(next: {
    preset?: TimesheetPreset
    from?: DayKey
    to?: DayKey
    tech?: string | null
  }) {
    const params = new URLSearchParams()
    const tech = next.tech === undefined ? data.technicianId : next.tech
    if (next.from && next.to) {
      params.set('from', next.from)
      params.set('to', next.to)
    } else if (next.preset && next.preset !== 'this-week') {
      params.set('preset', next.preset)
    }
    if (tech) params.set('tech', tech)
    startNavigation(() => {
      router.push(`${pathname}${params.size ? `?${params}` : ''}`, { scroll: false })
    })
  }

  /** Keep the current range, change only the technician. */
  function selectTechnician(value: string) {
    const tech = value === 'all' ? null : value
    if (data.preset) navigate({ preset: data.preset, tech })
    else navigate({ from: view.range.from, to: view.range.to, tech })
  }

  function refresh() {
    router.refresh()
    void refreshMyOpenClock()
  }

  async function handleExport() {
    setExporting(true)
    try {
      const result = await exportTimesheetCsv({
        from: view.range.from,
        to: view.range.to,
        ...(data.technicianId ? { technicianId: data.technicianId } : {}),
      })
      if (!result.success || !result.data) {
        toast.error(result.error ?? 'The export failed. Try again.')
        return
      }
      // A byte-order mark so Excel reads names with accents correctly.
      const blob = new Blob([`﻿${result.data.csv}`], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = result.data.filename
      link.click()
      URL.revokeObjectURL(url)
      if (result.data.truncated) {
        toast.warning(
          `Exported the first ${result.data.rowCount} entries. Narrow the range to export the rest.`
        )
      } else {
        toast.success(
          `Exported ${result.data.rowCount} ${result.data.rowCount === 1 ? 'entry' : 'entries'}`
        )
      }
    } finally {
      setExporting(false)
    }
  }

  async function handleStop(entry: { id: string; technicianName: string; job: { label: string } }) {
    const ok = await confirm({
      title: 'Stop this clock?',
      description: `${entry.technicianName}'s clock on ${entry.job.label} stops now. The time so far is kept, and the entry is marked as adjusted by you.`,
      confirmLabel: 'Stop clock',
    })
    if (!ok) return
    const result = await stopTimeEntry({ id: entry.id })
    if (!result.success || !result.data) {
      toast.error(result.error ?? 'The clock could not be stopped.')
      return
    }
    toast.success(
      result.data.alreadyStopped
        ? 'That clock had already stopped.'
        : `Stopped after ${formatMinutes(result.data.minutes)}`
    )
    refresh()
  }

  async function handleDelete(entry: TimesheetEntry) {
    const ok = await confirm({
      title: 'Delete this time entry?',
      description: `${entry.technicianName}, ${formatMinutes(entry.minutes)} on ${entry.job.label}. This cannot be undone; the audit log keeps a record of what was deleted.`,
      confirmLabel: 'Delete entry',
      destructive: true,
    })
    if (!ok) return
    const result = await deleteTimeEntry({ id: entry.id })
    if (!result.success) {
      toast.error(result.error ?? 'The entry could not be deleted.')
      return
    }
    toast.success('Time entry deleted')
    refresh()
  }

  const rangeLabel =
    view.range.from === view.range.to
      ? formatDayKey(view.range.from, locale, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
      : `${formatDayKey(view.range.from, locale, { day: 'numeric', month: 'short' })} – ${formatDayKey(view.range.to, locale, { day: 'numeric', month: 'short', year: 'numeric' })}`

  const selectedTechnicianName = data.technicianId
    ? technicians.find((t) => t.id === data.technicianId)?.name
    : null

  return (
    <div className="flex flex-col gap-4">
      {/* Title and the page's two actions. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">Timesheets</h1>
          <p className="text-sm text-muted-foreground">
            {rangeLabel}
            {selectedTechnicianName && <> · {selectedTechnicianName}</>}
            <span className="whitespace-nowrap"> · Workshop time: {tz.replace(/_/g, ' ')}</span>
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleExport}
            disabled={exporting || !hasEntries}
            title={hasEntries ? undefined : 'There is nothing in this range to export.'}
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Download className="h-4 w-4" aria-hidden />
            )}
            Export CSV
          </Button>
          {data.canEdit && (
            <Button
              type="button"
              onClick={() => setAddOpen(true)}
              disabled={activeTechnicians.length === 0}
              title={activeTechnicians.length === 0 ? 'Add a technician first.' : undefined}
            >
              <Plus className="h-4 w-4" aria-hidden />
              Add entry
            </Button>
          )}
        </div>
      </div>

      {/* Filters. */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="group"
          aria-label="Date range"
          className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0 lg:pb-0"
        >
          {TIMESHEET_PRESETS.map((preset) => (
            <Button
              key={preset}
              type="button"
              size="sm"
              variant={data.preset === preset ? 'secondary' : 'ghost'}
              aria-pressed={data.preset === preset}
              className={cn('shrink-0', data.preset === preset && 'ring-1 ring-inset ring-border')}
              onClick={() => navigate({ preset })}
            >
              {PRESET_LABELS[preset]}
            </Button>
          ))}
          <CustomRangeButton
            active={data.preset === null}
            from={view.range.from}
            to={view.range.to}
            onApply={(from, to) => navigate({ from, to })}
          />
        </div>
        <div className="flex items-center gap-2">
          {navigating && (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Loading" />
          )}
          <Label htmlFor="timesheet-technician" className="sr-only">
            Technician
          </Label>
          <Select value={data.technicianId ?? 'all'} onValueChange={selectTechnician}>
            <SelectTrigger id="timesheet-technician" className="h-9 w-full lg:w-56">
              <SelectValue placeholder="All technicians" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All technicians</SelectItem>
              {technicians.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                  {!t.isActive && ' (inactive)'}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {!data.timeZoneConfigured && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
          <span>
            The workshop has no time zone set, so days are counted in UTC.{' '}
            <Link
              href="/settings/localization"
              className="font-medium text-brand-text underline-offset-4 hover:underline"
            >
              Set it in Localization settings
            </Link>
            .
          </span>
        </p>
      )}

      {data.truncated && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
          This range has more entries than the page can show at once. Totals and the list cover the
          most recent ones; narrow the range for the complete picture, or export it.
        </p>
      )}

      {/* Headline figures. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure icon={Timer} label="Total time" value={formatMinutes(view.kpis.totalMinutes)} />
        <Figure
          icon={Users}
          label="Technicians with time"
          value={`${view.kpis.techniciansWithTime}`}
          detail={`of ${view.kpis.roster} active`}
        />
        <Figure
          icon={Clock}
          label="On the clock now"
          value={`${view.kpis.onTheClock}`}
          highlight={view.kpis.onTheClock > 0}
        />
        <Figure
          icon={CalendarRange}
          label="Average per active day"
          value={
            view.kpis.averagePerActiveDay === null
              ? '—'
              : formatMinutes(view.kpis.averagePerActiveDay)
          }
          detail={
            view.kpis.activeDays > 0
              ? `over ${view.kpis.activeDays} technician-${view.kpis.activeDays === 1 ? 'day' : 'days'}`
              : undefined
          }
        />
      </div>

      {/* Clocks running right now. */}
      {view.running.length > 0 && (
        <section
          aria-labelledby="running-heading"
          className="rounded-lg border border-brand/30 bg-brand/5 p-3"
        >
          <h2 id="running-heading" className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <span className="h-2 w-2 rounded-full bg-brand" aria-hidden />
            On the clock now
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {view.running.map((clock) => {
              const minutes = Math.max(
                0,
                Math.round(
                  ((now ?? new Date(data.now).getTime()) - new Date(clock.startedAt).getTime()) /
                    60_000
                )
              )
              return (
                <li
                  key={clock.id}
                  className="flex items-center gap-3 rounded-md border bg-card px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{clock.technicianName}</p>
                    {clock.job.href ? (
                      <Link
                        href={clock.job.href}
                        className="block truncate text-xs text-brand-text underline-offset-4 hover:underline"
                      >
                        {clock.job.label}
                      </Link>
                    ) : (
                      <p className="truncate text-xs text-muted-foreground">{clock.job.label}</p>
                    )}
                  </div>
                  <span className="text-sm font-semibold tabular-nums">
                    {formatMinutes(minutes)}
                  </span>
                  {data.canEdit && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleStop(clock)}
                      aria-label={`Stop ${clock.technicianName}'s clock`}
                    >
                      <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
                      Stop
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {!hasTechnicians ? (
        <EmptyState
          icon={UserX}
          title="No technicians yet"
          body="Timesheets are kept per technician. Add your technicians on the Work Board, and link each one to their user account so they can clock on to jobs themselves."
          action={
            <Button asChild>
              <Link href="/work-board">Add technicians on the Work Board</Link>
            </Button>
          }
        />
      ) : (
        <>
          <section
            aria-labelledby="overview-heading"
            className="rounded-lg border bg-card shadow-sm"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-3">
              <h2 id="overview-heading" className="text-sm font-semibold">
                Overview
              </h2>
              <p className="text-xs text-muted-foreground">
                {view.gridDays.length > 0
                  ? 'Shaded against an 8-hour day. Select a cell to see that day.'
                  : `Day-by-day columns show for ranges up to ${MAX_GRID_DAYS} days. Totals cover the whole range.`}
              </p>
            </div>
            <TimesheetGrid
              view={view}
              today={today}
              locale={locale}
              onSelectCell={(technicianId, day) =>
                navigate({ from: day, to: day, tech: technicianId })
              }
            />
          </section>

          <section aria-labelledby="entries-heading" className="flex flex-col gap-3">
            <h2 id="entries-heading" className="text-sm font-semibold">
              Entries
            </h2>
            {hasEntries ? (
              <TimesheetEntries
                view={view}
                locale={locale}
                timeFormat={timeFormat}
                canEdit={data.canEdit}
                onCorrect={(entry) =>
                  setEditing({
                    id: entry.id,
                    technicianName: entry.technicianName,
                    jobLabel: entry.job.label,
                    startedAt: entry.startedAt,
                    endedAt: entry.endedAt,
                    note: entry.note,
                  })
                }
                onStop={handleStop}
                onDelete={handleDelete}
              />
            ) : (
              <EmptyState
                icon={Timer}
                title="No time in this range"
                body={
                  selectedTechnicianName
                    ? `${selectedTechnicianName} has no clocked or manual time for ${rangeLabel}.`
                    : `Nobody has clocked or added time for ${rangeLabel}. Technicians clock on from a job's page.`
                }
                action={
                  data.canEdit && activeTechnicians.length > 0 ? (
                    <Button type="button" variant="outline" onClick={() => setAddOpen(true)}>
                      <Plus className="h-4 w-4" aria-hidden />
                      Add entry
                    </Button>
                  ) : undefined
                }
              />
            )}
          </section>
        </>
      )}

      {data.canEdit && (
        <TimeEntryDialog
          mode="add"
          open={addOpen}
          onOpenChange={setAddOpen}
          timeZone={tz}
          technicians={technicians}
          defaultTechnicianId={data.technicianId}
          onSaved={refresh}
        />
      )}
      {data.canEdit && editing && (
        <TimeEntryDialog
          mode="edit"
          open={Boolean(editing)}
          onOpenChange={(open) => !open && setEditing(null)}
          timeZone={tz}
          entry={editing}
          onSaved={refresh}
        />
      )}
    </div>
  )
}

function Figure({
  icon: Icon,
  label,
  value,
  detail,
  highlight = false,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  value: string
  detail?: string
  highlight?: boolean
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-lg border bg-card px-4 py-3 shadow-sm',
        highlight && 'border-brand/40'
      )}
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand/10 text-brand-text">
        <Icon className="h-4 w-4" aria-hidden />
      </div>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
        <p className="text-xl font-semibold leading-tight tabular-nums">{value}</p>
        {detail && <p className="truncate text-xs text-muted-foreground">{detail}</p>}
      </div>
    </div>
  )
}

function EmptyState({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  body: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed bg-card px-6 py-10 text-center">
      <Icon className="h-8 w-8 text-muted-foreground/60" aria-hidden />
      <p className="text-sm font-semibold">{title}</p>
      <p className="max-w-md text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

function CustomRangeButton({
  active,
  from,
  to,
  onApply,
}: {
  active: boolean
  from: DayKey
  to: DayKey
  onApply: (from: DayKey, to: DayKey) => void
}) {
  const [open, setOpen] = useState(false)
  const [draftFrom, setDraftFrom] = useState(from)
  const [draftTo, setDraftTo] = useState(to)
  const problem = validateRange({ from: draftFrom, to: draftTo })

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setDraftFrom(from)
          setDraftTo(to)
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant={active ? 'secondary' : 'ghost'}
          aria-pressed={active}
          className={cn('shrink-0', active && 'ring-1 ring-inset ring-border')}
        >
          <CalendarRange className="h-3.5 w-3.5" aria-hidden />
          Custom range
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72">
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (problem) return
            setOpen(false)
            onApply(draftFrom, draftTo)
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="timesheet-from">From</Label>
            <DateInput id="timesheet-from" value={draftFrom} onChange={setDraftFrom} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="timesheet-to">To</Label>
            <DateInput id="timesheet-to" value={draftTo} onChange={setDraftTo} />
          </div>
          {problem && (
            <p role="alert" className="text-xs text-destructive-text">
              {problem}
            </p>
          )}
          <Button type="submit" size="sm" disabled={Boolean(problem)}>
            Show range
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  )
}
