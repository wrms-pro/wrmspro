/**
 * "You are still clocked on."
 *
 * The property worth pinning is the one this codebase has now got wrong three
 * times in different places: a failed lookup is "could not ask", not "the
 * answer is no". A licence check treated an unreachable server as an invalid
 * licence; a scheduler treated an unreachable database as another instance
 * holding the lease. Here, clearing the indicator when the request fails would
 * tell a mechanic they had clocked off while the clock was still running.
 */
import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/work-orders' }))
vi.mock('@/features/vehicles/Actions/timeEntryActions', () => ({
  getMyOpenTimeEntry: vi.fn(),
}))

import { getMyOpenTimeEntry } from '@/features/vehicles/Actions/timeEntryActions'
import { RunningClockIndicator } from '@/components/running-clock-indicator'

const RUNNING = {
  success: true as const,
  data: {
    id: 'te-1',
    startedAt: new Date(Date.now() - 95 * 60_000),
    serviceRecord: { id: 'sr-1', title: 'Brake job', invoiceNumber: 'INV-1042' },
  },
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('RunningClockIndicator', () => {
  it('says nothing when no clock is running', async () => {
    vi.mocked(getMyOpenTimeEntry).mockResolvedValue({ success: true, data: null } as never)

    const { container } = render(<RunningClockIndicator />)

    await waitFor(() => expect(getMyOpenTimeEntry).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('names the job and how long it has been running', async () => {
    vi.mocked(getMyOpenTimeEntry).mockResolvedValue(RUNNING as never)

    render(<RunningClockIndicator />)

    // The invoice number, not the internal id: it is what is written on the
    // job card the mechanic is standing next to.
    const link = await screen.findByRole('link', { name: /INV-1042/ })
    expect(link).toHaveTextContent('1h 35m')
  })

  it('keeps showing the clock when the check fails', async () => {
    // Could-not-ask is not clocked-off. Clearing here would be a quiet lie in
    // the one place a mechanic looks to decide whether to clock off.
    vi.mocked(getMyOpenTimeEntry).mockResolvedValueOnce(RUNNING as never)
    render(<RunningClockIndicator />)
    await screen.findByRole('link', { name: /INV-1042/ })

    vi.mocked(getMyOpenTimeEntry).mockResolvedValue({
      success: false,
      error: 'Network error',
    } as never)

    // Nothing re-renders it away: the failed answer is discarded, not applied.
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /INV-1042/ })).toBeInTheDocument()
    })
  })

  it('falls back to the job title when there is no invoice number yet', async () => {
    vi.mocked(getMyOpenTimeEntry).mockResolvedValue({
      success: true,
      data: {
        ...RUNNING.data,
        serviceRecord: { id: 'sr-1', title: 'Brake job', invoiceNumber: null },
      },
    } as never)

    render(<RunningClockIndicator />)

    expect(await screen.findByRole('link', { name: /Brake job/ })).toBeInTheDocument()
  })

  it('renders minutes alone under the hour', async () => {
    vi.mocked(getMyOpenTimeEntry).mockResolvedValue({
      success: true,
      data: { ...RUNNING.data, startedAt: new Date(Date.now() - 25 * 60_000) },
    } as never)

    render(<RunningClockIndicator />)

    const link = await screen.findByRole('link', { name: /INV-1042/ })
    expect(link).toHaveTextContent('25m')
    expect(link.textContent, 'never "0h 25m"').not.toContain('0h')
  })
})
