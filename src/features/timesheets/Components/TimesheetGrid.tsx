'use client'

import { formatMinutes, REFERENCE_DAY_MINUTES, type DayKey } from '@/lib/timesheet-time'
import { cn } from '@/lib/utils'
import type { TimesheetView } from '../Lib/buildTimesheet'
import { formatDayKey } from './format-day'

/**
 * Technicians down, workshop days across.
 *
 * Each cell is shaded against an eight-hour day using the brand token, in
 * steps rather than a gradient so two cells either look the same or clearly do
 * not. The number is always printed; the shade only helps the eye find the
 * long and the empty days. Clicking a cell narrows the page to that person on
 * that day.
 */

/** Share of the reference day → how much brand to mix in. */
function shade(minutes: number): string | undefined {
  if (minutes <= 0) return undefined
  const ratio = minutes / REFERENCE_DAY_MINUTES
  const percent = ratio >= 1 ? 34 : ratio >= 0.75 ? 26 : ratio >= 0.5 ? 18 : ratio >= 0.25 ? 11 : 6
  return `color-mix(in oklab, var(--brand) ${percent}%, transparent)`
}

export function TimesheetGrid({
  view,
  today,
  locale,
  onSelectCell,
}: {
  view: TimesheetView
  today: DayKey
  locale: string
  onSelectCell: (technicianId: string | null, day: DayKey) => void
}) {
  const days = view.gridDays
  const showDays = days.length > 0

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <caption className="sr-only">
          Minutes clocked per technician per day, from {view.range.from} to {view.range.to}
        </caption>
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-10 min-w-36 border-b bg-card px-3 py-2 text-left text-xs font-medium text-muted-foreground"
            >
              Technician
            </th>
            {days.map((day) => (
              <th
                key={day}
                scope="col"
                className={cn(
                  'min-w-16 border-b px-1 py-2 text-center text-xs font-medium text-muted-foreground',
                  day === today && 'text-brand-text'
                )}
              >
                <span className="block">{formatDayKey(day, locale, { weekday: 'short' })}</span>
                <span className="block tabular-nums">
                  {formatDayKey(day, locale, { day: 'numeric', month: 'short' })}
                </span>
              </th>
            ))}
            <th
              scope="col"
              className="min-w-20 border-b px-3 py-2 text-right text-xs font-medium text-muted-foreground"
            >
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {view.rows.map((row) => (
            <tr key={row.key}>
              <th
                scope="row"
                className="sticky left-0 z-10 border-b bg-card px-3 py-2 text-left font-medium"
              >
                <span className="block max-w-44 truncate">{row.name}</span>
                {!row.isActive && (
                  <span className="text-xs font-normal text-muted-foreground">Inactive</span>
                )}
              </th>
              {days.map((day) => {
                const minutes = row.days[day] ?? 0
                return (
                  <td key={day} className="border-b p-0.5 text-center">
                    <button
                      type="button"
                      onClick={() => onSelectCell(row.technicianId, day)}
                      disabled={!row.technicianId}
                      className={cn(
                        'h-9 w-full rounded-md text-xs tabular-nums transition-colors hover:ring-1 hover:ring-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:hover:ring-0',
                        minutes > 0 ? 'font-medium text-foreground' : 'text-muted-foreground/60',
                        minutes > REFERENCE_DAY_MINUTES && 'ring-1 ring-inset ring-brand/40'
                      )}
                      style={{ backgroundColor: shade(minutes) }}
                      aria-label={`${row.name}, ${formatDayKey(day, locale, { weekday: 'long', day: 'numeric', month: 'long' })}: ${minutes > 0 ? formatMinutes(minutes) : 'no time'}. Show this day.`}
                    >
                      {minutes > 0 ? formatMinutes(minutes) : '—'}
                    </button>
                  </td>
                )
              })}
              <td className="border-b px-3 py-2 text-right font-semibold tabular-nums">
                {formatMinutes(row.totalMinutes)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th
              scope="row"
              className="sticky left-0 z-10 bg-card px-3 py-2 text-left text-xs font-medium text-muted-foreground"
            >
              {showDays ? 'Day total' : 'Total'}
            </th>
            {days.map((day) => (
              <td
                key={day}
                className="px-1 py-2 text-center text-xs font-medium tabular-nums text-muted-foreground"
              >
                {view.dayTotals[day] ? formatMinutes(view.dayTotals[day]) : '—'}
              </td>
            ))}
            <td className="px-3 py-2 text-right font-semibold tabular-nums">
              {formatMinutes(view.kpis.totalMinutes)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
