/**
 * The board could already draw overlapping jobs -- layout.ts lays them out side
 * by side -- but nothing ever rejected one. Overlap was a rendering concern, so
 * a technician could be booked on two jobs at once and the only symptom was two
 * narrow cards in a lane.
 *
 * These are the advisory checks. The concurrency control is the exclusion
 * constraint in the migration; see the note at the top of booking-conflicts.ts.
 */
import { describe, expect, it } from 'vitest'
import {
  bookedMinutesOn,
  capacityOn,
  conflictsFor,
  findConflicts,
  overlaps,
  type Scheduled,
} from '@/lib/booking-conflicts'

const at = (hhmm: string) => new Date(`2026-08-28T${hhmm}:00`)

function job(id: string, start: string | null, end: string | null, extra: Partial<Scheduled> = {}) {
  return {
    id,
    startDateTime: start ? at(start) : null,
    endDateTime: end ? at(end) : null,
    technicianId: 'tech-1',
    ...extra,
  } satisfies Scheduled
}

describe('overlaps', () => {
  it('is half-open: touching is not overlapping', () => {
    // Back-to-back is the normal shape of a diary. Treating it as a clash
    // would make every adjacent pair report a conflict.
    expect(overlaps(at('09:00'), at('10:00'), at('10:00'), at('11:00'))).toBe(false)
  })

  it('detects a genuine overlap in either direction', () => {
    expect(overlaps(at('09:00'), at('11:00'), at('10:00'), at('12:00'))).toBe(true)
    expect(overlaps(at('10:00'), at('12:00'), at('09:00'), at('11:00'))).toBe(true)
  })

  it('detects containment', () => {
    expect(overlaps(at('09:00'), at('17:00'), at('12:00'), at('13:00'))).toBe(true)
  })
})

describe('findConflicts', () => {
  it('finds none in a back-to-back day', () => {
    expect(findConflicts([job('a', '09:00', '10:00'), job('b', '10:00', '11:00')])).toEqual([])
  })

  it('catches one technician booked on two jobs at once', () => {
    const conflicts = findConflicts([job('a', '09:00', '11:00'), job('b', '10:00', '12:00')])
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]).toMatchObject({
      kind: 'technician',
      resourceId: 'tech-1',
      a: 'a',
      b: 'b',
      overlapMinutes: 60,
    })
  })

  it('does not call different technicians at the same time a conflict', () => {
    // A workshop with four technicians is supposed to run four jobs at once.
    // A checker that flagged this would be switched off within a day.
    expect(
      findConflicts([
        job('a', '09:00', '11:00', { technicianId: 'tech-1' }),
        job('b', '09:00', '11:00', { technicianId: 'tech-2' }),
      ])
    ).toEqual([])
  })

  it('catches a double-booked bay independently of the technician', () => {
    const conflicts = findConflicts([
      job('a', '09:00', '11:00', { technicianId: 'tech-1', workBayId: 'lift-1' }),
      job('b', '10:00', '12:00', { technicianId: 'tech-2', workBayId: 'lift-1' }),
    ])
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]).toMatchObject({ kind: 'work-bay', resourceId: 'lift-1' })
  })

  it('reports both when the same pair clashes on technician and bay', () => {
    const conflicts = findConflicts([
      job('a', '09:00', '11:00', { technicianId: 'tech-1', workBayId: 'lift-1' }),
      job('b', '10:00', '12:00', { technicianId: 'tech-1', workBayId: 'lift-1' }),
    ])
    expect(conflicts.map((c) => c.kind).sort()).toEqual(['technician', 'work-bay'])
  })

  it('ignores jobs nobody is assigned to', () => {
    // Scheduled but unassigned is a normal state on a planning board.
    expect(
      findConflicts([
        job('a', '09:00', '11:00', { technicianId: null }),
        job('b', '09:00', '11:00', { technicianId: null }),
      ])
    ).toEqual([])
  })

  it('ignores unscheduled jobs', () => {
    expect(findConflicts([job('a', null, null), job('b', '09:00', '11:00')])).toEqual([])
  })

  it('ignores a zero-length or inverted booking', () => {
    // Neither occupies a real interval, so neither can clash.
    expect(findConflicts([job('a', '09:00', '09:00'), job('b', '09:00', '11:00')])).toEqual([])
    expect(findConflicts([job('a', '11:00', '09:00'), job('b', '09:00', '11:00')])).toEqual([])
  })

  it('finds every colliding pair, not just the first', () => {
    // The all-day job clashes with both of the others; those two do not clash
    // with each other, so two pairs, not three. The scan sorts by start and
    // stops early once a job begins after the current one ends -- correct
    // precisely because everything later starts later still.
    const conflicts = findConflicts([
      job('all-day', '09:00', '17:00'),
      job('b', '10:00', '11:00'),
      job('c', '12:00', '13:00'),
    ])
    expect(conflicts).toHaveLength(2)
    expect(conflicts.every((c) => c.a === 'all-day')).toBe(true)
  })

  it('does not stop early when a later job still overlaps', () => {
    // Guards the early exit: a long job starting second must still be compared
    // against everything after it.
    const conflicts = findConflicts([
      job('short', '09:00', '10:00'),
      job('long', '09:30', '17:00'),
      job('late', '16:00', '18:00'),
    ])
    expect(conflicts).toHaveLength(2)
  })

  it('measures how much they overlap', () => {
    const [conflict] = findConflicts([job('a', '09:00', '10:30'), job('b', '10:00', '11:00')])
    expect(conflict.overlapMinutes).toBe(30)
  })
})

describe('conflictsFor', () => {
  const diary = [job('existing-1', '09:00', '11:00'), job('existing-2', '14:00', '16:00')]

  it('reports what a proposed booking would clash with', () => {
    const conflicts = conflictsFor(job('new', '10:00', '12:00'), diary)
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0].b === 'existing-1' || conflicts[0].a === 'existing-1').toBe(true)
  })

  it('accepts a booking that fits in the gap', () => {
    expect(conflictsFor(job('new', '11:00', '14:00'), diary)).toEqual([])
  })

  it('does not report a rescheduled job as clashing with itself', () => {
    // The mistake that makes a naive check reject every edit: the job being
    // moved is still in the diary it is being compared against.
    const moved = job('existing-1', '09:30', '11:30')
    expect(conflictsFor(moved, diary)).toEqual([])
  })

  it('reports only the candidate clashes, not pre-existing ones', () => {
    const messyDiary = [job('x', '09:00', '11:00'), job('y', '10:00', '12:00')]
    // x and y already clash with each other; that is not this save's problem.
    expect(conflictsFor(job('new', '15:00', '16:00'), messyDiary)).toEqual([])
  })
})

describe('bookedMinutesOn', () => {
  const day = at('12:00')

  it('adds up a day', () => {
    expect(bookedMinutesOn([job('a', '09:00', '11:00'), job('b', '13:00', '14:30')], day)).toBe(210)
  })

  it('counts only the part of an overnight job that falls in the day', () => {
    // Otherwise a long job makes every day it touches look full.
    const overnight = {
      id: 'long',
      startDateTime: new Date('2026-08-27T22:00:00'),
      endDateTime: new Date('2026-08-28T02:00:00'),
      technicianId: 'tech-1',
    }
    expect(bookedMinutesOn([overnight], day)).toBe(120)
  })

  it('ignores jobs on other days entirely', () => {
    const other = {
      id: 'other',
      startDateTime: new Date('2026-09-01T09:00:00'),
      endDateTime: new Date('2026-09-01T17:00:00'),
      technicianId: 'tech-1',
    }
    expect(bookedMinutesOn([other], day)).toBe(0)
  })

  it('is zero for an empty diary', () => {
    expect(bookedMinutesOn([], day)).toBe(0)
  })
})

describe('capacityOn', () => {
  const day = at('12:00')
  // 480 minutes is the default on both Technician and WorkBay.
  const CAPACITY = 480

  it('reports a normal day', () => {
    const check = capacityOn([job('a', '09:00', '15:00')], day, CAPACITY)
    expect(check).toMatchObject({
      bookedMinutes: 360,
      remainingMinutes: 120,
      isOverbooked: false,
      utilisationPercent: 75,
    })
  })

  it('reports overbooking rather than refusing it', () => {
    // A service advisor squeezing in a regular, or a job booked at ninety
    // minutes that will really take twenty, is a legitimate decision. What was
    // missing was making it visible, not making it impossible.
    const check = capacityOn([job('a', '08:00', '20:00')], day, CAPACITY)
    expect(check.isOverbooked).toBe(true)
    expect(check.remainingMinutes).toBeLessThan(0)
    expect(check.utilisationPercent).toBeGreaterThan(100)
  })

  it('treats an exactly full day as not overbooked', () => {
    const check = capacityOn([job('a', '09:00', '17:00')], day, CAPACITY)
    expect(check.bookedMinutes).toBe(480)
    expect(check.isOverbooked).toBe(false)
    expect(check.utilisationPercent).toBe(100)
  })

  it('does not divide by zero for a resource with no capacity set', () => {
    expect(capacityOn([job('a', '09:00', '10:00')], day, 0)).toMatchObject({
      utilisationPercent: 0,
      isOverbooked: true,
    })
  })
})

describe('the multi-day caveat', () => {
  it('reports a multi-day job as clashing with work inside its span', () => {
    // Not obviously desirable, and pinned deliberately. The demo seed does
    // exactly this: a rebuild spanning Mon 07:00 -> Wed 16:00 plus a separate
    // job on the Wednesday afternoon. If start..end is the SPAN a job runs
    // across rather than the hours a technician is occupied, this is a false
    // positive -- and an exclusion constraint built on the same reading would
    // make multi-day jobs unbookable.
    //
    // See the note at the top of booking-conflicts.ts. This test exists so the
    // behaviour is a recorded decision rather than a surprise.
    const rebuild = {
      id: 'rebuild',
      startDateTime: new Date('2026-08-24T07:00:00'),
      endDateTime: new Date('2026-08-26T16:00:00'),
      technicianId: 'tech-2',
    }
    const wednesday = {
      id: 'wednesday-job',
      startDateTime: new Date('2026-08-26T13:00:00'),
      endDateTime: new Date('2026-08-26T15:30:00'),
      technicianId: 'tech-2',
    }
    expect(findConflicts([rebuild, wednesday])).toHaveLength(1)
  })
})
