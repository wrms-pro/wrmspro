/**
 * A job's Clocked time block.
 *
 *  - It lists every stretch with its technician, source and who adjusted it.
 *  - "Add … h as labor" hands the billable hours to the job's labour form and
 *    touches no time entry: clocked time and billed time stay separate.
 *  - When the viewer's own clock is on another job, the button says "Switch
 *    to this job" and says what that does, rather than failing on click.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/vehicles/veh-1/service/sr-1' }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/vehicles/Actions/timeEntryActions', () => ({
  getTimeEntriesForRecord: vi.fn(),
  getMyOpenTimeEntry: vi.fn(),
  clockIn: vi.fn(),
  clockOut: vi.fn(),
}))
vi.mock('@/features/timesheets/Actions/timesheetActions', () => ({
  correctTimeEntry: vi.fn(),
  createTimeEntry: vi.fn(),
  searchTimesheetJobs: vi.fn(),
}))

import {
  clockIn,
  clockOut,
  getMyOpenTimeEntry,
  getTimeEntriesForRecord,
} from '@/features/vehicles/Actions/timeEntryActions'
import { correctTimeEntry } from '@/features/timesheets/Actions/timesheetActions'
import { TimeClockPanel } from '@/features/vehicles/Components/service-page/TimeClockPanel'

const ENTRIES = {
  success: true,
  data: {
    entries: [
      {
        id: 'te-2',
        startedAt: new Date('2026-09-25T09:00:00Z'),
        endedAt: new Date('2026-09-25T10:00:00Z'),
        endReason: 'completed',
        billableMinutes: null,
        note: null,
        technicianId: 'tech-1',
        technicianName: 'Aroha',
        source: 'manual',
        adjustedByName: 'Mere Manager',
        adjustedAt: new Date('2026-09-25T11:00:00Z'),
      },
      {
        id: 'te-1',
        startedAt: new Date('2026-09-25T07:00:00Z'),
        endedAt: new Date('2026-09-25T07:30:00Z'),
        endReason: 'paused',
        billableMinutes: null,
        note: null,
        technicianId: 'tech-1',
        technicianName: 'Aroha',
        source: 'app',
        adjustedByName: null,
        adjustedAt: null,
      },
    ],
    summary: {
      workedMinutes: 90,
      billableMinutes: 90,
      blockedMinutes: 0,
      isRunning: false,
      entryCount: 2,
      billableHours: 1.5,
    },
    canEditTimesheets: true,
  },
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getTimeEntriesForRecord).mockResolvedValue(ENTRIES as never)
  vi.mocked(getMyOpenTimeEntry).mockResolvedValue({ success: true, data: null } as never)
})

function renderPanel(onAddLabour = vi.fn()) {
  render(
    <TimeClockPanel
      serviceRecordId="sr-1"
      jobStatus="in-progress"
      jobLabel="INV-1 · Brakes"
      onAddLabour={onAddLabour}
    />
  )
  return onAddLabour
}

describe('TimeClockPanel', () => {
  it('lists every stretch with its source and who adjusted it', async () => {
    renderPanel()
    expect(await screen.findByText('Manual')).toBeInTheDocument()
    expect(screen.getByText('App')).toBeInTheDocument()
    expect(screen.getByText('Adjusted by Mere Manager')).toBeInTheDocument()
    expect(screen.getByText('1h 30m clocked')).toBeInTheDocument()
  })

  it('adds the billable hours as labor without touching any time entry', async () => {
    const onAddLabour = renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: 'Add 1.5 h as labor' }))

    expect(onAddLabour).toHaveBeenCalledWith(1.5)
    expect(clockIn).not.toHaveBeenCalled()
    expect(clockOut).not.toHaveBeenCalled()
    expect(correctTimeEntry).not.toHaveBeenCalled()
  })

  it('offers to switch, and explains it, when your clock is on another job', async () => {
    vi.mocked(getMyOpenTimeEntry).mockResolvedValue({
      success: true,
      data: {
        id: 'te-9',
        startedAt: new Date(),
        serviceRecord: {
          id: 'sr-9',
          title: 'Timing belt',
          invoiceNumber: 'INV-9',
          vehicleId: 'veh-9',
        },
      },
    } as never)
    vi.mocked(clockIn).mockResolvedValue({
      success: true,
      data: { id: 'te-10', alreadyRunning: false, switchedFrom: { id: 'te-9', job: 'INV-9' } },
    } as never)

    renderPanel()
    const button = await screen.findByRole('button', { name: /Switch to this job/ })
    expect(screen.getByText(/Switching stops it there and starts it here/)).toBeInTheDocument()
    expect(screen.getByText('INV-9')).toBeInTheDocument()

    fireEvent.click(button)
    await waitFor(() => expect(clockIn).toHaveBeenCalled())
    expect(vi.mocked(clockIn).mock.calls[0][0]).toMatchObject({
      serviceRecordId: 'sr-1',
      switch: true,
    })
  })

  it('never submits the job form it sits inside', async () => {
    renderPanel()
    await screen.findByText('Manual')
    for (const button of screen.getAllByRole('button')) {
      expect(button.getAttribute('type'), button.textContent ?? '').toBe('button')
    }
  })

  it('offers correction only to those who may make it', async () => {
    vi.mocked(getTimeEntriesForRecord).mockResolvedValue({
      ...ENTRIES,
      data: { ...ENTRIES.data, canEditTimesheets: false },
    } as never)
    renderPanel()
    await screen.findByText('Manual')
    expect(screen.queryByRole('button', { name: /Correct/ })).not.toBeInTheDocument()
  })
})
