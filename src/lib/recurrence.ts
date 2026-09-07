/**
 * When a recurring thing next runs.
 *
 * This existed four times -- the recurring-invoice cron and its action, the
 * report-schedule cron and its action -- and the copies disagreed about what a
 * quarter is. Both invoice copies advanced three months; both report copies
 * advanced **four**, so a workshop asking for a quarterly report got one every
 * four months, three times a year.
 *
 * ## Why not `setMonth(getMonth() + n)`
 *
 * All four did that, and it overflows. `setMonth` on the 31st of January asks
 * for the 31st of February, which JavaScript rolls forward into March:
 *
 *   31 Jan -> 3 Mar -> 3 Apr -> 3 May
 *   31 Mar -> 1 May -> 1 Jun
 *
 * A monthly invoice starting on the 29th, 30th or 31st therefore **skips a
 * month** -- eleven invoices in the first year instead of twelve -- and its
 * date moves permanently. For an unattended job that bills customers, a
 * silently missing month is the part that matters.
 *
 * Adding months from the 1st and then clamping to the last valid day gives the
 * conventional answer: 31 Jan -> 28 Feb, 31 Mar -> 30 Apr.
 *
 * ## What this still does not do
 *
 * Once clamped, the day sticks. 31 Jan becomes 28 Feb and then 28 Mar, where a
 * billing system with an anchor would return to the 31st. Fixing that needs the
 * original day-of-month stored on the schedule, which neither model has -- and
 * inventing one from `createdAt` would be wrong for any schedule whose first
 * run was set to a different date. Recorded rather than guessed at.
 */

/** Frequencies measured in days. */
const DAYS: Record<string, number> = {
  daily: 1,
  weekly: 7,
  biweekly: 14,
}

/** Frequencies measured in months. A quarter is three of them. */
const MONTHS: Record<string, number> = {
  monthly: 1,
  bimonthly: 2,
  quarterly: 3,
  semiannually: 6,
  yearly: 12,
}

/**
 * Add whole months without rolling into the next one. Negative counts go
 * backwards, which is what a reporting window needs.
 *
 * The date is moved to the 1st before the month changes, so the intermediate
 * value can never be an impossible date, then clamped to the last day the
 * target month actually has.
 */
export function addMonths(from: Date, months: number): Date {
  const day = from.getDate()
  const next = new Date(from)
  next.setDate(1)
  next.setMonth(next.getMonth() + months)
  const lastDayOfTargetMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()
  next.setDate(Math.min(day, lastDayOfTargetMonth))
  return next
}

/**
 * The next run after `from`.
 *
 * An unrecognised frequency returns the date unchanged, which is what all four
 * originals did -- their switch had no default. A schedule with a bad frequency
 * therefore stops advancing rather than firing repeatedly, and the caller's
 * `nextRunDate` stays where it was.
 */
export function nextRunAfter(from: Date, frequency: string): Date {
  const days = DAYS[frequency]
  if (days !== undefined) {
    const next = new Date(from)
    next.setDate(next.getDate() + days)
    return next
  }

  const months = MONTHS[frequency]
  return months === undefined ? new Date(from) : addMonths(from, months)
}

/**
 * The next run strictly after `now`, keeping the schedule's own anchor.
 *
 * `nextRunAfter` advances exactly one period, which is right when a job runs
 * on time. It is wrong when a schedule is behind: advancing one period at a
 * time means a start date two years back raises one real invoice per tick
 * until the counter reaches today, and this job ticks hourly. Nothing stopped
 * such a date being entered -- the form is a plain date input with no minimum.
 *
 * Origo One chose to skip missed periods rather than bill them, matching the
 * report scheduler, so the arithmetic runs forward until it lands in the
 * future while the caller raises a single invoice for the current period.
 *
 * Advancing from `from` rather than from `now` is what keeps the anchor. A
 * monthly invoice dated the 1st stays on the 1st, where restarting from the
 * moment the job happened to run would walk it forward by the cron's lateness
 * every period.
 *
 * The loop is bounded. A frequency that does not repeat cannot terminate it,
 * and neither can a date arithmetic bug; either way the fallback is a date
 * known to be ahead of `now`.
 */
export function nextRunSkippingMissed(from: Date, frequency: string, now: Date): Date {
  if (!repeats(frequency)) return nextRunAfter(from, frequency)

  // Daily over a decade is ~3,650 turns of integer date arithmetic. The bound
  // is for the case that should be impossible, not the slow one.
  const MAX_PERIODS = 20_000
  let next = nextRunAfter(from, frequency)
  for (let i = 0; next <= now; i++) {
    if (i >= MAX_PERIODS) return nextRunAfter(now, frequency)
    next = nextRunAfter(next, frequency)
  }
  return next
}

/**
 * Whether a schedule's term has ended as of `now`, so there is nothing left to
 * bill.
 *
 * Since missed periods are skipped rather than back-billed (ADR-012), the
 * invoice a late run raises is the one for the period containing `now`. A
 * schedule whose end date is behind us has no such period, so it should
 * deactivate without billing.
 *
 * The cron used to read `endDate` only *after* creating an invoice, to decide
 * whether to deactivate. That is one invoice too late: a contract entered with
 * both its dates in the past -- a workshop recording an agreement that ran
 * through last year -- was immediately due, so it raised a real invoice dated
 * today and only then noticed it had finished.
 *
 * Comparing `nextRunDate` against `endDate` instead does not work, and looked
 * like it did. That contract's `nextRunDate` sits at the start of its term,
 * comfortably inside it; what has passed is the term itself, not the schedule's
 * position in it.
 */
export function termHasEnded(endDate: Date | null | undefined, now: Date): boolean {
  return endDate != null && endDate < now
}

/** Whether a frequency repeats at all. `once` and anything unknown do not. */
export function repeats(frequency: string): boolean {
  return frequency in DAYS || frequency in MONTHS
}

/**
 * Add whole calendar days.
 *
 * Not `getTime() + days * 86400000`. A day is not always 86,400,000
 * milliseconds: where clocks go back in autumn one of them is 25 hours, so
 * fourteen "days" of milliseconds from midnight land at 23:00 the evening
 * before, and a due date prints a day early. `setDate` moves calendar days.
 */
export function addDays(from: Date | string, days: number): Date {
  const next = new Date(from)
  next.setDate(next.getDate() + days)
  return next
}
