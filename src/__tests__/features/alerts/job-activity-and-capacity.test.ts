/**
 * Job activity alerts and the tire hotel capacity warning.
 *
 *  - status changes map to completed / parked / resumed, nothing else alerts;
 *  - an alert is sent only when the workshop switched that kind on;
 *  - the capacity warning fires on the crossing, not on every set after it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/notify', () => ({ notify: vi.fn() }))
vi.mock('@/lib/db', () => ({
  db: {
    appSetting: { findFirst: vi.fn() },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { db } from '@/lib/db'
import { notify } from '@/lib/notify'
import { alertJobActivity, statusActivity } from '@/features/notifications/Lib/jobActivityAlerts'
import { crossedThreshold } from '@/features/tire-hotel/Lib/capacityWarning'

describe('statusActivity', () => {
  it('names the three status changes that alert', () => {
    expect(statusActivity('in-progress', 'completed')).toBe('completed')
    expect(statusActivity('in-progress', 'waiting-parts')).toBe('parked')
    expect(statusActivity('waiting-parts', 'in-progress')).toBe('resumed')
  })
  it('ignores every other change, and no change', () => {
    expect(statusActivity('pending', 'in-progress')).toBeNull()
    expect(statusActivity('scheduled', 'pending')).toBeNull()
    expect(statusActivity('completed', 'completed')).toBeNull()
  })
})

describe('alertJobActivity', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
    vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
      fn(db)) as never)
  })
  const job = { id: 'sr-1', title: 'Brakes', invoiceNumber: 'INV-1', vehicleId: 'v-1' }

  it('sends nothing unless that alert is switched on', async () => {
    vi.mocked(db.appSetting.findFirst).mockResolvedValue(null as never)
    await alertJobActivity('org-a', 'completed', job)
    expect(notify).not.toHaveBeenCalled()
  })

  it('notifies the workshop, scoped and linked to the job, when it is on', async () => {
    vi.mocked(db.appSetting.findFirst).mockResolvedValue({ value: 'true' } as never)
    await alertJobActivity('org-a', 'technicianChanged', job, 'Chris Taylor')
    expect(vi.mocked(db.appSetting.findFirst).mock.calls[0][0]).toMatchObject({
      where: { organizationId: 'org-a', key: 'alerts.jobActivity.technicianChanged' },
    })
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-a',
        type: 'job_technicianChanged',
        message: 'INV-1 is now with Chris Taylor.',
        entityUrl: '/vehicles/v-1/service/sr-1',
      })
    )
  })

  it('never throws, so a failed alert cannot fail the change', async () => {
    vi.mocked(db.appSetting.findFirst).mockRejectedValue(new Error('db down'))
    await expect(alertJobActivity('org-a', 'parked', job)).resolves.toBeUndefined()
  })
})

describe('tire hotel capacity warning', () => {
  it('fires when a check-in crosses the threshold', () => {
    // 100 places, warn at 90%: 88 -> 92 crosses.
    expect(crossedThreshold(92, 4, 100, 90)).toBe(true)
  })
  it('does not fire again while already above it, or below it', () => {
    expect(crossedThreshold(96, 4, 100, 90)).toBe(false)
    expect(crossedThreshold(80, 4, 100, 90)).toBe(false)
  })
  it('does nothing with no shelves or no threshold', () => {
    expect(crossedThreshold(4, 4, 0, 90)).toBe(false)
    expect(crossedThreshold(95, 4, 100, 0)).toBe(false)
  })
})
