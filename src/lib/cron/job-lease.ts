/**
 * One instance at a time, per scheduled job.
 *
 * The twelve cron jobs run inside the Next.js process. At two instances every
 * one of them fires twice: two low-stock emails to the same workshop, two SMS
 * to the same customer, two recurring invoices for the same period. That is
 * risk R3 in the Phase 0 audit, and it is what stops this being run behind more
 * than one container.
 *
 * A **lease**, not a lock, because a lock needs releasing and an instance that
 * is OOM-killed mid-job releases nothing. A lease lapses on its own, so the
 * worst case is that the job waits out the remaining TTL and the next tick
 * picks it up.
 *
 * A table rather than `pg_advisory_lock`, because an advisory lock lives on a
 * connection and Prisma hands out pooled ones -- the release would have to
 * happen on the same connection that took it, which nothing here can promise.
 * `pg_advisory_xact_lock` avoids that but holds a transaction open for the
 * length of the job, and these jobs send email.
 *
 * This is not a work queue. It does not retry, it does not distribute, and it
 * does not survive being scaled to the point where one instance cannot keep up.
 * It closes the duplicate-execution hole with the database that already exists,
 * which is the difference between "cannot run two containers" and "can".
 * ADR-003 still describes the worker extraction, and this does not replace it.
 */

import { randomUUID } from 'node:crypto'
import { db } from '@/lib/db'
import { logger } from '@/lib/logger'

const log = logger.child({ component: 'job-lease' })

/**
 * Identifies this process. Regenerated on every boot on purpose: a restarted
 * instance must not recognise its own pre-crash lease as one it still holds,
 * or a crash loop would keep renewing a lease it is not acting on.
 */
export const INSTANCE_ID = randomUUID()

/** How long a lease lasts if the holder never releases it. */
export const DEFAULT_LEASE_MS = 10 * 60 * 1000

export type LeaseOutcome = 'ran' | 'held-elsewhere' | 'failed'

/**
 * Take the lease for `name`, run `work`, then release it.
 *
 * Returns 'held-elsewhere' without running when another instance holds an
 * unexpired lease. That is the normal path on every instance but one, and it is
 * not an error.
 *
 * Returns 'failed' when the lease table could not be reached. The tick is
 * skipped either way -- failing closed is right, see `acquire` -- but the two
 * are not the same thing and were reported as if they were. A single-instance
 * deployment with a database outage logged "Lease held elsewhere", which sends
 * whoever is reading looking for a second instance that does not exist.
 *
 * `ttlMs` must exceed how long the job can take. If it does not, a second
 * instance may start the job while the first is still working -- the lease has
 * expired, and nothing here can tell a slow holder from a dead one. Choose it
 * from the job's worst case, not its average.
 */
export async function withJobLease(
  name: string,
  work: () => Promise<void>,
  ttlMs: number = DEFAULT_LEASE_MS
): Promise<LeaseOutcome> {
  const claim = await acquire(name, ttlMs)

  if (claim === 'held-elsewhere') {
    log.debug('Lease held elsewhere, skipping', { job: name })
    return 'held-elsewhere'
  }
  if (claim === 'unreachable') {
    // `acquire` already logged the cause; saying it twice adds nothing.
    return 'failed'
  }

  try {
    await work()
    return 'ran'
  } catch (error) {
    // Rethrowing would leave the lease held for its full TTL, and the caller
    // already logs. Reported here so a job failing under a lease is not
    // indistinguishable from one that never got the lease.
    log.error('Job failed while holding its lease', { job: name, err: error })
    return 'failed'
  } finally {
    await release(name)
  }
}

/**
 * Claim the lease, or report why not.
 *
 * One statement, so two instances racing cannot both win: the conflicting
 * upsert is resolved by the row lock Postgres takes on the existing row, and
 * the `WHERE` then sees the other transaction's committed `expiresAt`.
 */
type Claim = 'acquired' | 'held-elsewhere' | 'unreachable'

async function acquire(name: string, ttlMs: number): Promise<Claim> {
  try {
    const rows = await db.$queryRaw<{ holder: string }[]>`
      INSERT INTO "job_leases" ("name", "holder", "expiresAt", "startedAt", "updatedAt")
      VALUES (
        ${name},
        ${INSTANCE_ID},
        NOW() + (${ttlMs} * INTERVAL '1 millisecond'),
        NOW(),
        NOW()
      )
      ON CONFLICT ("name") DO UPDATE
        SET "holder"    = EXCLUDED."holder",
            "expiresAt" = EXCLUDED."expiresAt",
            "startedAt" = NOW(),
            "updatedAt" = NOW()
        WHERE "job_leases"."expiresAt" < NOW()
      RETURNING "holder"
    `
    return rows.length > 0 ? 'acquired' : 'held-elsewhere'
  } catch (error) {
    // A lease we cannot take is a job we do not run. Failing closed is right:
    // the alternative is every instance running the job whenever the lease
    // table is unreachable, which is the exact duplication this prevents.
    //
    // Distinct from 'held-elsewhere' only in what it is called. Both skip the
    // tick; one of them is an outage and should not read as routine.
    log.error('Could not acquire lease; skipping this tick', { job: name, err: error })
    return 'unreachable'
  }
}

/**
 * Expire the lease, but only if we still hold it.
 *
 * The holder check matters: if this job overran its TTL and another instance
 * took over, releasing unconditionally would cut that instance's lease out from
 * under it while it is still working.
 */
async function release(name: string): Promise<void> {
  try {
    await db.$executeRaw`
      UPDATE "job_leases"
         SET "expiresAt" = NOW(), "updatedAt" = NOW()
       WHERE "name" = ${name} AND "holder" = ${INSTANCE_ID}
    `
  } catch (error) {
    // Not fatal. The lease expires on its own; this only shortens the wait.
    log.warn('Could not release lease; it will expire', { job: name, err: error })
  }
}
