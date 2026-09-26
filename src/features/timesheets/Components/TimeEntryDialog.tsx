'use client'

import { useEffect, useId, useState } from 'react'
import { Check, ChevronsUpDown, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { DateInput } from '@/components/ui/date-input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { dayKeyInZone, timeOfDayInZone } from '@/lib/timesheet-time'
import { correctTimeEntry, createTimeEntry, searchTimesheetJobs } from '../Actions/timesheetActions'

/**
 * Add a stretch by hand, or correct one. One form for every place that does
 * either -- the Timesheets page, Quick Add, and a job's clock panel -- so the
 * rules the person sees are the same wherever they meet them.
 *
 * Times are typed in the workshop's time zone and the dialog says which one,
 * because the person correcting payroll is often not in the workshop. The
 * server does the conversion; the browser's zone is never used.
 */

export type EditableEntry = {
  id: string
  technicianName: string
  jobLabel: string
  startedAt: Date | string
  endedAt: Date | string | null
  note: string | null
}

type JobOption = {
  id: string
  title: string
  invoiceNumber: string | null
  status: string
  vehicle: { make: string; model: string; year: number; licensePlate: string | null } | null
}

function jobOptionLabel(job: Pick<JobOption, 'title' | 'invoiceNumber'>) {
  return job.invoiceNumber ? `${job.invoiceNumber} · ${job.title}` : job.title
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  timeZone: string
  onSaved: () => void
} & (
  | {
      mode: 'add'
      technicians: Array<{ id: string; name: string; isActive: boolean }>
      defaultTechnicianId?: string | null
      /** Fixes the job, as on a job card; the picker is then not shown. */
      fixedJob?: { id: string; label: string } | null
    }
  | { mode: 'edit'; entry: EditableEntry }
)

export function TimeEntryDialog(props: Props) {
  const { open, onOpenChange, timeZone, onSaved } = props
  const fieldId = useId()
  const [technicianId, setTechnicianId] = useState('')
  const [job, setJob] = useState<{ id: string; label: string } | null>(null)
  const [date, setDate] = useState('')
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const editing = props.mode === 'edit' ? props.entry : null
  const running = editing ? !editing.endedAt : false

  // Reset from the props each time the dialog opens, so a cancelled edit does
  // not leak into the next one.
  useEffect(() => {
    if (!open) return
    setErrors({})
    setServerError(null)
    if (props.mode === 'edit') {
      const started = new Date(props.entry.startedAt)
      setDate(dayKeyInZone(started, timeZone))
      setStartTime(timeOfDayInZone(started, timeZone))
      setEndTime(
        props.entry.endedAt ? timeOfDayInZone(new Date(props.entry.endedAt), timeZone) : ''
      )
      setNote(props.entry.note ?? '')
    } else {
      const active = props.technicians.filter((t) => t.isActive)
      setTechnicianId(
        props.defaultTechnicianId && active.some((t) => t.id === props.defaultTechnicianId)
          ? props.defaultTechnicianId
          : active.length === 1
            ? active[0].id
            : ''
      )
      setJob(props.fixedJob ?? null)
      setDate(dayKeyInZone(new Date(), timeZone))
      setStartTime('')
      setEndTime('')
      setNote('')
    }
  }, [open])

  const crossesMidnight = Boolean(startTime && endTime && endTime < startTime)

  function validate(): boolean {
    const next: Record<string, string> = {}
    if (props.mode === 'add') {
      if (!technicianId) next.technician = 'Pick a technician.'
      if (!job) next.job = 'Pick the job this time was spent on.'
    }
    if (!date) next.date = 'Enter the date the work started.'
    if (!startTime) next.start = 'Enter a start time.'
    if (startTime && endTime && startTime === endTime)
      next.end = 'The end time is the same as the start time.'
    if (editing && !running && !endTime) next.end = 'A stopped entry needs an end time.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function save() {
    if (!validate()) return
    setSaving(true)
    setServerError(null)
    try {
      const result =
        props.mode === 'edit'
          ? await correctTimeEntry({ id: props.entry.id, date, startTime, endTime, note })
          : await createTimeEntry({
              technicianId,
              serviceRecordId: job?.id,
              date,
              startTime,
              endTime,
              note,
            })
      if (!result.success) {
        setServerError(result.error ?? 'The entry could not be saved.')
        return
      }
      toast.success(props.mode === 'edit' ? 'Time entry corrected' : 'Time entry added')
      onOpenChange(false)
      onSaved()
    } finally {
      setSaving(false)
    }
  }

  const title = props.mode === 'edit' ? 'Correct time entry' : 'Add time entry'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Times are in workshop time ({timeZone.replace(/_/g, ' ')}).
            {props.mode === 'add' && ' Entries added here are marked Manual.'}
          </DialogDescription>
        </DialogHeader>

        <form
          id={`${fieldId}-form`}
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            // React bubbles through portals: on a job page this dialog sits
            // inside the job's own form, which must not submit with it.
            event.stopPropagation()
            void save()
          }}
        >
          {props.mode === 'edit' ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-md border bg-muted/30 px-3 py-2 text-sm">
              <dt className="text-muted-foreground">Technician</dt>
              <dd className="truncate font-medium">{props.entry.technicianName}</dd>
              <dt className="text-muted-foreground">Job</dt>
              <dd className="truncate font-medium">{props.entry.jobLabel}</dd>
            </dl>
          ) : (
            <>
              <div className="grid gap-2">
                <Label htmlFor={`${fieldId}-technician`}>Technician</Label>
                <Select value={technicianId} onValueChange={setTechnicianId}>
                  <SelectTrigger
                    id={`${fieldId}-technician`}
                    aria-invalid={Boolean(errors.technician)}
                    className="w-full"
                  >
                    <SelectValue placeholder="Pick a technician" />
                  </SelectTrigger>
                  <SelectContent>
                    {props.technicians
                      .filter((t) => t.isActive)
                      .map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                {errors.technician && (
                  <p role="alert" className="text-xs text-destructive-text">
                    {errors.technician}
                  </p>
                )}
              </div>

              <div className="grid gap-2">
                <Label htmlFor={`${fieldId}-job`}>Job</Label>
                {props.fixedJob ? (
                  <p
                    id={`${fieldId}-job`}
                    className="rounded-md border bg-muted/30 px-3 py-2 text-sm"
                  >
                    {props.fixedJob.label}
                  </p>
                ) : (
                  <JobPicker
                    id={`${fieldId}-job`}
                    value={job}
                    onChange={setJob}
                    invalid={Boolean(errors.job)}
                  />
                )}
                {errors.job && (
                  <p role="alert" className="text-xs text-destructive-text">
                    {errors.job}
                  </p>
                )}
              </div>
            </>
          )}

          <div className="grid gap-2">
            <Label htmlFor={`${fieldId}-date`}>Date</Label>
            <DateInput id={`${fieldId}-date`} value={date} onChange={setDate} />
            {errors.date && (
              <p role="alert" className="text-xs text-destructive-text">
                {errors.date}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor={`${fieldId}-start`}>Start</Label>
              <Input
                id={`${fieldId}-start`}
                type="time"
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
                aria-invalid={Boolean(errors.start)}
                className="tabular-nums"
              />
              {errors.start && (
                <p role="alert" className="text-xs text-destructive-text">
                  {errors.start}
                </p>
              )}
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${fieldId}-end`}>End</Label>
              <Input
                id={`${fieldId}-end`}
                type="time"
                value={endTime}
                onChange={(event) => setEndTime(event.target.value)}
                aria-invalid={Boolean(errors.end)}
                aria-describedby={`${fieldId}-end-hint`}
                className="tabular-nums"
              />
              {errors.end ? (
                <p role="alert" className="text-xs text-destructive-text">
                  {errors.end}
                </p>
              ) : (
                <p id={`${fieldId}-end-hint`} className="text-xs text-muted-foreground">
                  {crossesMidnight
                    ? 'Ends the next day.'
                    : editing
                      ? running
                        ? 'Leave empty to keep the clock running.'
                        : 'Required for a stopped entry.'
                      : 'Leave empty to start a running clock.'}
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`${fieldId}-note`}>Note</Label>
            <Textarea
              id={`${fieldId}-note`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={1000}
              rows={2}
              placeholder="Why this was added or changed (optional)"
            />
          </div>

          {serverError && (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive-text"
            >
              {serverError}
            </p>
          )}
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form={`${fieldId}-form`} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {props.mode === 'edit' ? 'Save correction' : 'Add entry'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Search jobs by title, invoice number or plate. */
function JobPicker({
  id,
  value,
  onChange,
  invalid,
}: {
  id: string
  value: { id: string; label: string } | null
  onChange: (job: { id: string; label: string }) => void
  invalid: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [options, setOptions] = useState<JobOption[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    const timer = setTimeout(async () => {
      const result = await searchTimesheetJobs({ query })
      if (cancelled) return
      setLoading(false)
      if (result.success && result.data) {
        setOptions(result.data as JobOption[])
        setError(null)
      } else {
        setError(result.error ?? 'Could not search jobs.')
      }
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [open, query])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          className={cn('w-full justify-between font-normal', !value && 'text-muted-foreground')}
        >
          <span className="truncate">
            {value ? value.label : 'Search by job, invoice or plate'}
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] min-w-72 p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Job title, invoice number or plate"
            value={query}
            onValueChange={setQuery}
          />
          <CommandList>
            {loading ? (
              <div className="flex items-center gap-2 px-3 py-4 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Searching…
              </div>
            ) : error ? (
              <p role="alert" className="px-3 py-4 text-sm text-destructive-text">
                {error}
              </p>
            ) : (
              <CommandEmpty>
                {query ? 'No job matches that.' : 'No open jobs. Search to find any job.'}
              </CommandEmpty>
            )}
            {!loading &&
              !error &&
              options.map((option) => {
                const label = jobOptionLabel(option)
                return (
                  <CommandItem
                    key={option.id}
                    value={option.id}
                    onSelect={() => {
                      onChange({ id: option.id, label })
                      setOpen(false)
                    }}
                    className="flex items-start gap-2"
                  >
                    <Check
                      className={cn(
                        'mt-0.5 h-4 w-4 shrink-0',
                        value?.id === option.id ? 'opacity-100' : 'opacity-0'
                      )}
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <span className="block truncate">{label}</span>
                      {option.vehicle && (
                        <span className="block truncate text-xs text-muted-foreground">
                          {option.vehicle.year} {option.vehicle.make} {option.vehicle.model}
                          {option.vehicle.licensePlate && (
                            <span className="ml-1 font-mono">{option.vehicle.licensePlate}</span>
                          )}
                        </span>
                      )}
                    </span>
                  </CommandItem>
                )
              })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
