'use client'

import Link from 'next/link'
import { MoreHorizontal, Pencil, Square, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatTime } from '@/lib/format'
import { type DayKey, dayKeyInZone, formatMinutes } from '@/lib/timesheet-time'
import { SOURCE_LABELS, type TimesheetView, type TimeEntrySource } from '../Lib/buildTimesheet'
import { formatDayKey } from './format-day'

export type TimesheetEntry = TimesheetView['groups'][number]['entries'][number]

/**
 * The detail list: one heading per workshop day, newest first, each with the
 * minutes that fell on that day -- the same figure as the grid's column, so
 * the two can be checked against each other.
 */

const SOURCE_VARIANT: Record<TimeEntrySource, 'outline' | 'secondary'> = {
  web: 'outline',
  app: 'outline',
  manual: 'secondary',
}

export function TimesheetEntries({
  view,
  locale,
  timeFormat,
  canEdit,
  onCorrect,
  onStop,
  onDelete,
}: {
  view: TimesheetView
  locale: string
  timeFormat: '12h' | '24h'
  canEdit: boolean
  onCorrect: (entry: TimesheetEntry) => void
  onStop: (entry: TimesheetEntry) => void
  onDelete: (entry: TimesheetEntry) => void
}) {
  const tz = view.timeZone
  const time = (date: Date) => formatTime(date, timeFormat, tz)
  /** A time on another day than the row's heading carries its date. */
  const timeOn = (date: Date, day: DayKey) => {
    const other = dayKeyInZone(date, tz)
    return other === day
      ? time(date)
      : `${formatDayKey(other, locale, { day: 'numeric', month: 'short' })} ${time(date)}`
  }

  return (
    <div className="space-y-4">
      {view.groups.map((group) => (
        <section
          key={group.day}
          aria-labelledby={`day-${group.day}`}
          className="overflow-hidden rounded-lg border bg-card shadow-sm"
        >
          <header className="flex items-baseline justify-between gap-3 border-b bg-muted/30 px-4 py-2">
            <h3 id={`day-${group.day}`} className="text-sm font-semibold">
              {formatDayKey(group.day, locale, { weekday: 'long', day: 'numeric', month: 'long' })}
            </h3>
            <p className="text-sm tabular-nums text-muted-foreground">
              <span className="sr-only">Day total </span>
              <span className="font-semibold text-foreground">
                {formatMinutes(group.totalMinutes)}
              </span>
            </p>
          </header>

          {group.entries.length === 0 ? (
            <p className="px-4 py-3 text-xs text-muted-foreground">
              Only the end of a stretch that started the day before. It is listed under that day.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Technician</TableHead>
                    <TableHead>Job</TableHead>
                    <TableHead>Vehicle</TableHead>
                    <TableHead className="text-right">Start</TableHead>
                    <TableHead className="text-right">End</TableHead>
                    <TableHead className="text-right">Duration</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Note</TableHead>
                    {canEdit && (
                      <TableHead className="w-10">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {group.entries.map((entry) => {
                    const running = !entry.endedAt
                    return (
                      <TableRow key={entry.id}>
                        <TableCell className="whitespace-nowrap font-medium">
                          {entry.technicianName}
                        </TableCell>
                        <TableCell className="max-w-56">
                          {entry.job.href ? (
                            <Link
                              href={entry.job.href}
                              className="block truncate text-brand-text underline-offset-4 hover:underline"
                            >
                              {entry.job.label}
                            </Link>
                          ) : (
                            <span className="block truncate text-muted-foreground">
                              {entry.job.label}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="max-w-48">
                          <span className="block truncate">{entry.vehicle ?? '—'}</span>
                          {entry.plate && (
                            <span className="font-mono text-xs text-muted-foreground">
                              {entry.plate}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">
                          {timeOn(entry.startedAt, group.day)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">
                          {running ? (
                            <span className="inline-flex items-center gap-1.5 font-medium text-brand-text">
                              <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden />
                              Running
                            </span>
                          ) : (
                            timeOn(entry.endedAt as Date, group.day)
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">
                          {formatMinutes(entry.minutes)}
                          {entry.crossesMidnight && (
                            <span className="block text-[11px] font-normal text-muted-foreground">
                              over midnight
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge variant={SOURCE_VARIANT[entry.source]}>
                            {SOURCE_LABELS[entry.source]}
                          </Badge>
                          {entry.adjustedByName && (
                            <span className="mt-0.5 block text-[11px] text-muted-foreground">
                              Adjusted by {entry.adjustedByName}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="max-w-56 text-muted-foreground">
                          <span className="line-clamp-2 text-xs">{entry.note || '—'}</span>
                        </TableCell>
                        {canEdit && (
                          <TableCell className="text-right">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Actions for ${entry.technicianName}'s entry at ${time(entry.startedAt)}`}
                                >
                                  <MoreHorizontal className="h-4 w-4" aria-hidden />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onSelect={() => onCorrect(entry)}>
                                  <Pencil className="h-4 w-4" aria-hidden />
                                  Correct
                                </DropdownMenuItem>
                                {running && (
                                  <DropdownMenuItem onSelect={() => onStop(entry)}>
                                    <Square className="h-4 w-4" aria-hidden />
                                    Stop clock
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  variant="destructive"
                                  onSelect={() => onDelete(entry)}
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden />
                                  Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        )}
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </section>
      ))}
    </div>
  )
}
