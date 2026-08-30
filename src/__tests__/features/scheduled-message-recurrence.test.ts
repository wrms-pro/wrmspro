/**
 * When a repeating message goes out next.
 *
 * `nextSendAt` had no tests, and it decides whether a customer is messaged.
 * The cron behind it runs every minute, so anything that leaves a schedule in
 * the past is reconsidered sixty times an hour.
 *
 * The flood itself was already prevented: the cron refuses to send a message
 * more than a day late, on the grounds that it is no longer the message the
 * workshop meant to send. What was left was the churn -- advancing one period
 * per tick meant a message back-dated a year spent hours walking forward a day
 * at a time. These pin both halves: nothing changes for a message that is on
 * time, and a back-dated one resolves in a single step.
 */
import { describe, expect, it } from 'vitest'
import { nextSendAt } from '@/features/scheduled-messages/Lib/dispatchScheduledMessage'

const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h)

describe('nextSendAt', () => {
  it('advances one period for a message that is on time', () => {
    const sendAt = at(2026, 8, 30)
    const now = at(2026, 8, 30, 10)

    expect(nextSendAt(sendAt, 'daily', null, now)).toEqual(at(2026, 8, 31))
  })

  it('resolves a back-dated schedule in one step', () => {
    const sendAt = at(2025, 8, 30)
    const now = at(2026, 8, 30, 10)

    const next = nextSendAt(sendAt, 'daily', null, now)

    expect(next, 'a back-dated message must not stay due').not.toBeNull()
    expect((next as Date).getTime()).toBeGreaterThan(now.getTime())
    expect(next).toEqual(at(2026, 8, 31))
  })

  it('keeps the time of day', () => {
    // The cron compares against `sendAt`, so drifting the hour would move when
    // a customer hears from the workshop.
    const next = nextSendAt(at(2026, 1, 5, 14), 'weekly', null, at(2026, 3, 1, 6))

    expect((next as Date).getHours()).toBe(14)
  })

  it('stops the series once past its end date', () => {
    const sendAt = at(2026, 8, 30)
    const endDate = at(2026, 8, 31)
    const now = at(2027, 1, 1)

    expect(
      nextSendAt(sendAt, 'daily', endDate, now),
      'skipping forward must not step over the end date'
    ).toBeNull()
  })

  it('stops for a frequency that does not repeat', () => {
    expect(nextSendAt(at(2026, 8, 30), 'once', null, at(2026, 8, 30, 10))).toBeNull()
    expect(nextSendAt(at(2026, 8, 30), 'whenever', null, at(2026, 8, 30, 10))).toBeNull()
  })
})
