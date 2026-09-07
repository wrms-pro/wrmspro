/**
 * Booking conflicts and workshop capacity.
 *
 * The board could already draw overlapping jobs -- `workboard/utils/layout.ts`
 * lays them out side by side -- but nothing ever *rejected* one. Overlap was a
 * rendering concern, so a technician could be booked on two jobs at once and
 * the only symptom was two narrow cards in a lane. `dailyCapacity` has been on
 * Technician and WorkBay all along, at 480 minutes, and nothing read it.
 *
 * ## Nothing calls this yet
 *
 * Deliberately. Wiring it means choosing which reading of a booking to enforce,
 * and that choice is open (below). Until then these functions have exactly one
 * consumer, their own test file. Stated here because a library named
 * `booking-conflicts` reads as protection that exists, and a reader who assumes
 * it is wired will conclude double-booking is already prevented. It is not.
 *
 * ## What this is, and what it is not
 *
 * This is the **advisory** half: what a UI needs to warn before saving, and
 * what a server action needs to refuse an obvious clash. It is *not* a
 * concurrency control -- two requests arriving together both read a clear
 * diary and both write. Relying on it alone to prevent double-booking would be
 * a check that looks right and loses the race, which is worse than none
 * because it reads as protection.
 *
 * The authoritative half would be a Postgres exclusion constraint. One is
 * drafted at prisma/manual/booking-exclusion-constraints.sql and deliberately
 * NOT under prisma/migrations, because it may be the wrong design:
 *
 *   ServiceRecord.startDateTime..endDateTime appears to be the SPAN a job runs
 *   across rather than the hours a technician is OCCUPIED. The demo seed books
 *   one technician on a rebuild from Monday 07:00 to Wednesday 16:00 and,
 *   separately, on a job inside that window -- three working days, not
 *   seventy-two continuous hours. Constrain the span and a multi-day job
 *   collides with everything that technician does all week.
 *
 * So these functions have the same caveat: a multi-day job WILL be reported as
 * conflicting with work inside its span. That is a faithful reading of the
 * data as stored. Whether it is the right answer depends on what a booking is
 * meant to mean, which is a product decision. Occupancy is what TimeEntry
 * records, and is the more likely place for a durable constraint.
 *
 * Intervals are half-open, `[start, end)`: a job ending at 12:00 and one
 * starting at 12:00 do not clash. That matches how the board already reasons
 * about time, and it is the difference between a back-to-back diary working
 * and every adjacent pair reporting a conflict.
 */

export type Scheduled = {
  id: string
  /** Null for an unscheduled job; it cannot clash with anything. */
  startDateTime: Date | null
  endDateTime: Date | null
  technicianId?: string | null
  workBayId?: string | null
}

export type ConflictKind = 'technician' | 'work-bay'

export type BookingConflict = {
  kind: ConflictKind
  /** The resource that is double-booked. */
  resourceId: string
  /** The two jobs that clash, in the order given. */
  a: string
  b: string
  overlapMinutes: number
}

/** Half-open overlap. Touching is not overlapping. */
export function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart < bEnd && aEnd > bStart
}

function overlapMinutes(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): number {
  const start = Math.max(aStart.getTime(), bStart.getTime())
  const end = Math.min(aEnd.getTime(), bEnd.getTime())
  return Math.max(0, Math.round((end - start) / 60_000))
}

/** A job can only clash if it occupies a real, positive interval. */
function isBookable(job: Scheduled): job is Scheduled & { startDateTime: Date; endDateTime: Date } {
  return (
    job.startDateTime !== null &&
    job.endDateTime !== null &&
    job.endDateTime.getTime() > job.startDateTime.getTime()
  )
}

/**
 * Every clash within a set of jobs.
 *
 * Checked per resource rather than pairwise across everything: two jobs at the
 * same time are only a conflict if they need the *same* technician or the same
 * bay. A workshop with four technicians is supposed to run four jobs at once,
 * and a checker that called that a conflict would be turned off within a day.
 *
 * A job with no technician and no bay cannot clash -- it is scheduled work
 * nobody is assigned to yet, which is a normal state on a planning board.
 */
export function findConflicts(jobs: Scheduled[]): BookingConflict[] {
  const conflicts: BookingConflict[] = []

  for (const [kind, pick] of [
    ['technician', (j: Scheduled) => j.technicianId],
    ['work-bay', (j: Scheduled) => j.workBayId],
  ] as const) {
    const byResource = new Map<string, (Scheduled & { startDateTime: Date; endDateTime: Date })[]>()

    for (const job of jobs) {
      const resourceId = pick(job)
      if (!resourceId || !isBookable(job)) continue
      const group = byResource.get(resourceId) ?? []
      group.push(job)
      byResource.set(resourceId, group)
    }

    for (const [resourceId, group] of byResource) {
      group.sort((x, y) => x.startDateTime.getTime() - y.startDateTime.getTime())
      for (let i = 0; i < group.length - 1; i++) {
        for (let j = i + 1; j < group.length; j++) {
          // Sorted by start, so once one starts at or after this one ends,
          // every later one does too.
          if (group[j].startDateTime >= group[i].endDateTime) break
          conflicts.push({
            kind,
            resourceId,
            a: group[i].id,
            b: group[j].id,
            overlapMinutes: overlapMinutes(
              group[i].startDateTime,
              group[i].endDateTime,
              group[j].startDateTime,
              group[j].endDateTime
            ),
          })
        }
      }
    }
  }

  return conflicts
}

/**
 * What a proposed booking would clash with.
 *
 * The question a save actually asks. The candidate is excluded from `existing`
 * by id, so rescheduling a job does not report it as clashing with itself --
 * the mistake that makes a naive check reject every edit.
 */
export function conflictsFor(candidate: Scheduled, existing: Scheduled[]): BookingConflict[] {
  const others = existing.filter((job) => job.id !== candidate.id)
  return findConflicts([candidate, ...others]).filter(
    (conflict) => conflict.a === candidate.id || conflict.b === candidate.id
  )
}

/**
 * Booked minutes for one resource on one calendar day.
 *
 * Jobs spanning midnight count only the part that falls inside the day, so a
 * long job does not make every day it touches look full.
 *
 * Uses local calendar days deliberately: a workshop's day is the one on its
 * wall, and comparing against UTC would put an early-morning booking on the
 * wrong side of midnight for half the world.
 */
export function bookedMinutesOn(jobs: Scheduled[], day: Date): number {
  const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate())
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60_000)

  let total = 0
  for (const job of jobs) {
    if (!isBookable(job)) continue
    total += overlapMinutes(job.startDateTime, job.endDateTime, dayStart, dayEnd)
  }
  return total
}

export type CapacityCheck = {
  bookedMinutes: number
  capacityMinutes: number
  /** Negative once overbooked. */
  remainingMinutes: number
  isOverbooked: boolean
  /** 0-100+, for a progress bar. */
  utilisationPercent: number
}

/**
 * How full a technician or bay is on a given day.
 *
 * Reports rather than refuses. Overbooking is a legitimate decision a service
 * advisor makes -- squeezing in a regular customer, or a job that will really
 * take twenty minutes of the ninety it is booked for. What was missing was
 * making it visible, not making it impossible.
 */
export function capacityOn(jobs: Scheduled[], day: Date, capacityMinutes: number): CapacityCheck {
  const booked = bookedMinutesOn(jobs, day)
  const capacity = Math.max(0, capacityMinutes)
  return {
    bookedMinutes: booked,
    capacityMinutes: capacity,
    remainingMinutes: capacity - booked,
    isOverbooked: booked > capacity,
    utilisationPercent: capacity === 0 ? 0 : Math.round((booked / capacity) * 100),
  }
}
