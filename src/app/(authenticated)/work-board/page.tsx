import { getTranslations } from 'next-intl/server'
import { PageHeader } from '@/components/page-header'
import { getTechnicians } from '@/features/workboard/Actions/technicianActions'
import { getWorkBays } from '@/features/workboard/Actions/workBayActions'
import {
  getBoardJobs,
  getUnassignedJobs,
  getWorkBoardSettings,
} from '@/features/workboard/Actions/boardActions'
import { WorkBoardClient } from '@/features/workboard/Components/WorkBoardClient'
import { getLayoutData } from '@/lib/get-layout-data'

/**
 * Today, as a calendar date in the workshop's own time zone.
 *
 * The server runs in UTC. `new Date()` there, between midnight and about ten
 * in the morning in Australia, is still yesterday -- so the board rendered and
 * prefetched last week's jobs on a Monday morning, and the client (which uses
 * the browser's clock) then disagreed with it about the date in the header.
 * The returned Date carries the workshop's calendar date in its *local*
 * fields, which is what getWeekStart reads.
 */
function todayIn(timeZone: string | undefined): Date {
  try {
    const ymd = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
    const [y, m, d] = ymd.split('-').map(Number)
    return new Date(y, m - 1, d)
  } catch {
    // An invalid zone string: fall back to the server clock rather than fail.
    return new Date()
  }
}

function getWeekStart(date: Date, weekStartDay: number): string {
  const d = new Date(date)
  const currentDay = d.getDay()
  const diff = (currentDay - weekStartDay + 7) % 7
  d.setDate(d.getDate() - diff)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}

export default async function WorkBoardPage() {
  // getLayoutData is memoised for the request, so this is the layout's own
  // read of the workshop's settings, not a second one.
  const [settingsResult, layout] = await Promise.all([getWorkBoardSettings(), getLayoutData()])
  const boardSettings =
    settingsResult.success && settingsResult.data
      ? settingsResult.data
      : { weekStartDay: 1, workDayStart: '07:00', workDayEnd: '15:00' }

  const timezone = layout.status === 'ok' ? layout.timezone : undefined
  const weekStart = getWeekStart(todayIn(timezone), boardSettings.weekStartDay)

  const [techResult, bayResult, assignResult, unassignedResult] = await Promise.all([
    getTechnicians(),
    getWorkBays(),
    getBoardJobs(weekStart),
    getUnassignedJobs(),
  ])

  if (!techResult.success) {
    return (
      <>
        <PageHeader />
        <div className="flex h-[50vh] items-center justify-center">
          <p className="text-muted-foreground">
            {techResult.error || (await getTranslations('workBoard.page'))('error')}
          </p>
        </div>
      </>
    )
  }

  const technicians = techResult.data ?? []
  const workBays = bayResult.success && bayResult.data ? bayResult.data : []
  const assignments = assignResult.success && assignResult.data ? assignResult.data : []
  const unassigned =
    unassignedResult.success && unassignedResult.data
      ? unassignedResult.data
      : { serviceRecords: [], inspections: [] }

  return (
    <>
      <PageHeader />
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-4 pt-0">
        <WorkBoardClient
          initialTechnicians={
            technicians as Parameters<typeof WorkBoardClient>[0]['initialTechnicians']
          }
          initialWorkBays={workBays}
          initialAssignments={
            assignments as Parameters<typeof WorkBoardClient>[0]['initialAssignments']
          }
          initialUnassigned={unassigned}
          initialWeekStart={weekStart}
          boardSettings={boardSettings}
        />
      </div>
    </>
  )
}
