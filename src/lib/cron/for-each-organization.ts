import { db } from '@/lib/db'
import { logger } from '@/lib/logger'

const log = logger.child({ component: 'cron' })

/**
 * Run a scheduled job once per workshop, with the tenant declared each time.
 *
 * ## The decision this implements
 *
 * ADR-014 class 3 is the set of cron sweeps that ask "which rows anywhere are
 * due?" — a question one `app.current_organization` cannot answer, so under
 * row-level security they find nothing and every job silently stops working.
 * The ADR offered two ways out and recommended a hybrid:
 *
 *   A. give the worker a second connection on a role exempt from the policies;
 *   B. list organisations and declare each in turn.
 *
 * **This is B, for all of them, including the retention sweeps the ADR would
 * have put on A.** The reasoning, recorded so it can be argued with:
 *
 * Option A's cost is an unpoliced database connection living in the background
 * process. That is the layer which exists to catch a cross-tenant bug, switched
 * off in precisely the place nobody is watching — no request, no user, no error
 * anyone sees. Buying throughput with it is the wrong trade for a product whose
 * entire tenancy effort has been about making isolation enforceable rather than
 * conventional.
 *
 * Option A also needs a second `DATABASE_URL`, a second role, and a rule that
 * its privileges never leak into the web process. That is real operational
 * surface for a benefit that is, at the stated scale, unmeasured.
 *
 * The objection to B is that one query becomes N. That is true and bounded: at
 * 1000 workshops these are 1000 indexed queries on a job that runs every few
 * minutes, and `scheduled_messages` already carries
 * `@@index([organizationId, sendAt])`. If it ever stops being fine, that will
 * be visible as a slow job with numbers attached, which is a better position to
 * revisit from than a guess made now.
 *
 * ## What iterating buys, beyond the tenancy
 *
 * One workshop's failure no longer ends the tick for everyone else. A single
 * `findMany` across every organisation is one statement: a bad row, a
 * constraint violation, a provider timeout inside the loop, and the remaining
 * workshops are simply not processed — silently, until someone notices their
 * reminders stopped. Here each workshop is its own attempt, and a failure is
 * logged against the organisation it belongs to.
 *
 * ## Why `work` is not handed a transaction
 *
 * Several of these jobs send email or SMS, and a transaction must not be held
 * open across someone else's server — `check:network-in-tx` refuses it. So the
 * caller opens `withTenant` around the parts that need it and keeps the sends
 * outside, which is the three-phase shape the messaging code already uses.
 */

export interface SweepResult<T> {
  /** How many workshops were visited. */
  organizations: number
  /** What `work` returned, for the ones that succeeded. */
  results: T[]
  /** The ones that threw, with the organisation each belongs to. */
  failures: { organizationId: string; error: unknown }[]
}

/**
 * The upper bound on workshops visited in one tick.
 *
 * Not because more would be wrong, but because an unbounded read on a table
 * that grows with the business is the thing `check:query-bounds` exists to
 * stop. If a deployment ever exceeds this the job will visit the first
 * `MAX_ORGANIZATIONS` and say so in its log line, which is a great deal better
 * than quietly taking longer every month.
 */
const MAX_ORGANIZATIONS = 5000

export async function forEachOrganization<T>(
  job: string,
  work: (organizationId: string) => Promise<T>
): Promise<SweepResult<T>> {
  // `organizations` is the tenant root: no organizationId of its own, no
  // policy, readable without a tenant declared. That is what makes B possible
  // at all.
  const organizations = await db.organization.findMany({
    select: { id: true },
    orderBy: { id: 'asc' },
    take: MAX_ORGANIZATIONS,
  })

  if (organizations.length === MAX_ORGANIZATIONS) {
    log.warn('sweep hit the organisation cap', { job, cap: MAX_ORGANIZATIONS })
  }

  const results: T[] = []
  const failures: { organizationId: string; error: unknown }[] = []

  // Sequential on purpose. These jobs write, send and hold connections; running
  // a thousand workshops concurrently would exhaust a pool of ten and turn a
  // background tick into an outage for every request being served at the time.
  for (const { id } of organizations) {
    try {
      results.push(await work(id))
    } catch (error) {
      failures.push({ organizationId: id, error })
      log.error('sweep failed for one organisation', { job, organizationId: id, err: error })
    }
  }

  if (failures.length > 0) {
    log.warn('sweep finished with failures', {
      job,
      organizations: organizations.length,
      failed: failures.length,
    })
  }

  return { organizations: organizations.length, results, failures }
}
