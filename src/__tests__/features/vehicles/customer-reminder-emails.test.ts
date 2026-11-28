/**
 * Customer inspection reminder emails, from the hourly reminder job.
 *
 *  - nothing is sent unless the workshop switched it on;
 *  - the booking link is stored before the email goes, so a link that reaches
 *    a customer always works;
 *  - a reminder counts as told only after a successful send -- a failed send
 *    is retried on the next run.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/email', () => ({
  sendOrgMail: vi.fn(),
  getOrgFromAddress: vi.fn().mockResolvedValue('QA Motors <shop@example.com>'),
}))
vi.mock('@/lib/db', () => ({
  db: {
    appSetting: { findMany: vi.fn() },
    reminder: { findMany: vi.fn(), updateMany: vi.fn() },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))

import { db } from '@/lib/db'
import { sendOrgMail } from '@/lib/email'
import { emailCustomerReminders } from '@/features/vehicles/Lib/reminderBookingData'

const NOW = new Date('2026-09-26T00:00:00Z')
const REMINDER = {
  id: 'rem-1',
  title: 'Annual safety inspection',
  dueDate: new Date('2026-10-06T00:00:00Z'),
  vehicle: {
    make: 'Toyota',
    model: 'HiLux',
    year: 2019,
    licensePlate: 'ABC123',
    customer: { name: 'Sam', email: 'sam@example.com' },
  },
}

function settings(extra: Record<string, string> = {}) {
  vi.mocked(db.appSetting.findMany).mockResolvedValue(
    Object.entries({ 'inspectionReminders.enabled': 'true', ...extra }).map(([key, value]) => ({
      key,
      value,
    })) as never
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  vi.mocked(db.reminder.findMany).mockResolvedValue([REMINDER] as never)
  vi.mocked(db.reminder.updateMany).mockResolvedValue({ count: 1 } as never)
  vi.mocked(sendOrgMail).mockResolvedValue(undefined as never)
})

describe('emailCustomerReminders', () => {
  it('does nothing while switched off', async () => {
    vi.mocked(db.appSetting.findMany).mockResolvedValue([] as never)
    expect(await emailCustomerReminders('org-a', NOW)).toBe(0)
    expect(db.reminder.findMany).not.toHaveBeenCalled()
    expect(sendOrgMail).not.toHaveBeenCalled()
  })

  it('stores the link, then emails it, then marks the customer told', async () => {
    settings()
    const order: string[] = []
    vi.mocked(db.reminder.updateMany).mockImplementation((async (args: {
      data: Record<string, unknown>
    }) => {
      order.push('bookingToken' in args.data ? 'store-link' : 'mark-told')
      return { count: 1 }
    }) as never)
    vi.mocked(sendOrgMail).mockImplementation((async () => {
      order.push('send')
    }) as never)

    expect(await emailCustomerReminders('org-a', NOW)).toBe(1)
    expect(order).toEqual(['store-link', 'send', 'mark-told'])

    const mail = vi.mocked(sendOrgMail).mock.calls[0][1] as {
      to: string
      subject: string
      html: string
    }
    expect(mail.to).toBe('sam@example.com')
    expect(mail.subject).toBe('Annual safety inspection due for your 2019 Toyota HiLux (ABC123)')
    const token = (
      vi.mocked(db.reminder.updateMany).mock.calls[0][0] as { data: { bookingToken: string } }
    ).data.bookingToken
    expect(mail.html).toContain(`/book/reminder/org-a/${token}`)
    // Only this workshop's reminders were read.
    expect(vi.mocked(db.reminder.findMany).mock.calls[0][0]).toMatchObject({
      where: { organizationId: 'org-a', customerNotifiedAt: null },
    })
  })

  it('leaves a reminder untold when the send fails, so it is retried', async () => {
    settings()
    vi.mocked(sendOrgMail).mockRejectedValue(new Error('smtp down'))
    expect(await emailCustomerReminders('org-a', NOW)).toBe(0)
    const marks = vi
      .mocked(db.reminder.updateMany)
      .mock.calls.filter((c) => 'customerNotifiedAt' in (c[0] as { data: object }).data)
    expect(marks).toEqual([])
  })

  it('asks the customer to call when direct booking is off, with no link', async () => {
    settings({
      'inspectionReminders.directBooking': 'false',
      'inspectionReminders.fallbackPhone': '02 9000 1234',
    })
    await emailCustomerReminders('org-a', NOW)
    const mail = vi.mocked(sendOrgMail).mock.calls[0][1] as { html: string }
    expect(mail.html).toContain('02 9000 1234')
    expect(mail.html).not.toContain('/book/reminder/')
  })
})
