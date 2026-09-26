import { ShieldAlert } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { getTimesheet } from '@/features/timesheets/Actions/timesheetActions'
import { TimesheetsClient } from '@/features/timesheets/Components/TimesheetsClient'
import { isDayKey, isTimesheetPreset, validateRange } from '@/lib/timesheet-time'

/**
 * Business → Timesheets.
 *
 * The filter lives in the URL -- `?preset=last-week`, `?from=…&to=…`,
 * `?tech=…` -- so a view can be bookmarked, shared with the bookkeeper, and
 * reloaded without losing its place. `?add=1` opens the Add entry dialog; it is
 * how Quick Add reaches the same form the page uses.
 */
export default async function TimesheetsPage({
  searchParams,
}: {
  searchParams: Promise<{
    preset?: string
    from?: string
    to?: string
    tech?: string
    add?: string
  }>
}) {
  const params = await searchParams

  // Only a well-formed filter is passed on. A hand-edited URL with a bad date
  // falls back to this week rather than to an error page.
  const customRange =
    isDayKey(params.from) &&
    isDayKey(params.to) &&
    validateRange({ from: params.from, to: params.to }) === null
      ? { from: params.from, to: params.to }
      : {}
  const result = await getTimesheet({
    ...customRange,
    ...(isTimesheetPreset(params.preset) && !('from' in customRange)
      ? { preset: params.preset }
      : {}),
    ...(params.tech ? { technicianId: params.tech } : {}),
  })

  if (!result.success || !result.data) {
    const denied = result.code === 'AUTHORIZATION_ERROR'
    return (
      <>
        <PageHeader />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <ShieldAlert className="h-8 w-8 text-muted-foreground" aria-hidden />
          <p className="max-w-md text-sm text-muted-foreground" role="alert">
            {denied
              ? 'You do not have access to Timesheets. Ask an owner or admin to give your role Timesheets → View.'
              : result.error || 'Timesheets could not be loaded. Reload the page to try again.'}
          </p>
        </div>
      </>
    )
  }

  return (
    <>
      <PageHeader />
      <div className="flex flex-1 flex-col gap-4 p-4 pt-0">
        <TimesheetsClient data={result.data} openAdd={params.add === '1'} />
      </div>
    </>
  )
}
