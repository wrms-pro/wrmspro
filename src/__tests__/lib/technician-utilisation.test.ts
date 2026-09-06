/**
 * How much of a technician's day went on the clock.
 *
 * `Technician.dailyCapacity` has been in the schema since the work board was
 * built, defaulting to 480 minutes, editable per person — and until now nothing
 * read it. Phase 2 of the roadmap asks for "technician workload & capacity";
 * this is the half of it that does not depend on the unresolved question of
 * what a *booking* means, because it measures what was actually clocked rather
 * than what was planned.
 *
 * The interesting decision is the denominator, and it is the thing most likely
 * to be "simplified" later into something wrong. See `utilisationOf`.
 */
import { describe, expect, it } from 'vitest'
import { daysWorked, utilisationOf, type TimeEntryLike } from '@/lib/labour-time'

const NOW = new Date('2026-09-06T18:00:00.000Z')

/** Minutes of clocked work on a given UTC day. */
function entry(day: string, startHour: number, minutes: number): TimeEntryLike {
  const startedAt = new Date(`${day}T${String(startHour).padStart(2, '0')}:00:00.000Z`)
  return {
    startedAt,
    endedAt: new Date(startedAt.getTime() + minutes * 60_000),
    billableMinutes: null,
  }
}

describe('daysWorked', () => {
  it('counts a day once, however many times the clock started', () => {
    // The ordinary shape of a day: on, break, on, lunch, on. Counting entries
    // instead of days would divide by five and report everyone at 20%.
    const day = [
      entry('2026-09-01', 8, 120),
      entry('2026-09-01', 10, 90),
      entry('2026-09-01', 13, 180),
    ]

    expect(daysWorked(day)).toBe(1)
  })

  it('counts separate days separately', () => {
    expect(daysWorked([entry('2026-09-01', 8, 60), entry('2026-09-02', 8, 60)])).toBe(2)
  })

  it('is zero for no entries', () => {
    expect(daysWorked([])).toBe(0)
  })

  it('attributes an overnight entry to the day it started', () => {
    // A night shift is one working day, not two half-capacity ones. Splitting
    // it would be more precise about minutes and wrong as a denominator.
    const overnight: TimeEntryLike = {
      startedAt: new Date('2026-09-01T22:00:00.000Z'),
      endedAt: new Date('2026-09-02T06:00:00.000Z'),
      billableMinutes: null,
    }

    expect(daysWorked([overnight])).toBe(1)
  })
})

describe('utilisationOf', () => {
  it('divides clocked minutes by capacity over the days clocked', () => {
    // Six hours on the clock against an eight-hour day.
    const result = utilisationOf([entry('2026-09-01', 8, 360)], 480, NOW)

    expect(result.workedMinutes).toBe(360)
    expect(result.capacityMinutes).toBe(480)
    expect(result.daysWorked).toBe(1)
    expect(result.percent).toBe(75)
  })

  it('multiplies capacity by the days worked, not the days in the range', () => {
    // Two days, six hours each. Dividing by a calendar month, or by anything
    // other than the days they were actually on, gives a different and wrong
    // answer -- and this product has no calendar of weekends, holidays, shift
    // patterns or leave to divide by instead.
    const result = utilisationOf(
      [entry('2026-09-01', 8, 360), entry('2026-09-03', 8, 360)],
      480,
      NOW
    )

    expect(result.daysWorked).toBe(2)
    expect(result.capacityMinutes).toBe(960)
    expect(result.percent).toBe(75)
  })

  it('reports over 100 rather than capping it', () => {
    // Ten hours against an eight-hour day. Capping this to 100 would hide the
    // overtime the number exists to surface.
    const result = utilisationOf([entry('2026-09-01', 7, 600)], 480, NOW)

    expect(result.percent).toBe(125)
  })

  it('uses this technician’s own capacity, not a constant', () => {
    // A part-timer on a four-hour day who worked four hours is fully utilised.
    // Measuring them against 480 would report them as permanently half idle.
    const fullTime = utilisationOf([entry('2026-09-01', 8, 240)], 480, NOW)
    const partTime = utilisationOf([entry('2026-09-01', 8, 240)], 240, NOW)

    expect(fullTime.percent).toBe(50)
    expect(partTime.percent).toBe(100)
  })

  it('is null rather than zero when there is nothing to divide by', () => {
    // "We could not measure" and "they did nothing" are different answers, and
    // a report that renders the first as 0% is lying about someone's day.
    expect(utilisationOf([], 480, NOW).percent).toBeNull()
    expect(utilisationOf([entry('2026-09-01', 8, 60)], 0, NOW).percent).toBeNull()
  })

  it('treats a negative capacity as no capacity rather than inverting the sign', () => {
    const result = utilisationOf([entry('2026-09-01', 8, 60)], -480, NOW)

    expect(result.capacityMinutes).toBe(0)
    expect(result.percent).toBeNull()
  })

  it('counts a running clock up to now, like every other labour figure', () => {
    // Started four hours before NOW and never stopped.
    const running: TimeEntryLike = {
      startedAt: new Date('2026-09-06T14:00:00.000Z'),
      endedAt: null,
      billableMinutes: null,
    }

    const result = utilisationOf([running], 480, NOW)

    expect(result.workedMinutes).toBe(240)
    expect(result.percent).toBe(50)
  })

  it('ignores billableMinutes, because this measures time spent not time charged', () => {
    // Written off to zero for goodwill. The technician still spent the morning
    // on it, and a utilisation report that followed the invoice would show them
    // as idle for work they actually did.
    const writtenOff: TimeEntryLike = { ...entry('2026-09-01', 8, 240), billableMinutes: 0 }

    expect(utilisationOf([writtenOff], 480, NOW).percent).toBe(50)
  })
})
