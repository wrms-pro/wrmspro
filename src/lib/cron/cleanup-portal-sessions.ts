import { CronJob } from 'cron'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { forEachOrganization } from './for-each-organization'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'

/** Every line this job writes carries `job`, so one job can be isolated in a log search. */
const log = logger.child({ job: 'cleanup-portal-sessions' })

/** One tick of the job, callable by the timer below or over HTTP (see cron/jobs.ts). */
export async function runCleanupPortalSessions(): Promise<void> {
  await withJobLease('cleanup-portal-sessions', async () => {
    try {
      const now = new Date()

      // `customer_sessions` is excluded from the policies (see
      // generate-rls-policies.ts: a session is how a customer is identified,
      // so scoping it by the identity it establishes is circular), and
      // `rate_limit_counters` has no organisation at all. Both stay as one
      // statement each.
      //
      // Rate-limit windows are the same kind of thing as the sessions:
      // short-lived rows nothing reads once they have expired. Swept here
      // rather than in their own job, because a job that only deletes
      // yesterday's counters does not earn a schedule of its own.
      const [deletedSessions, deletedCounters] = await Promise.all([
        db.customerSession.deleteMany({
          where: { expiresAt: { lt: now } },
        }),
        db.rateLimitCounter.deleteMany({
          where: { expiresAt: { lt: now } },
        }),
      ])

      // Magic links are tenant-owned, so this is per workshop. ADR-014
      // class 3, resolved by iterating rather than by an exempt connection.
      const sweep = await forEachOrganization('cleanup-portal-sessions', (organizationId) =>
        withTenant(organizationId, (tx) =>
          tx.customerMagicLink.deleteMany({
            where: {
              organizationId,
              OR: [{ expiresAt: { lt: now } }, { usedAt: { not: null } }],
            },
          })
        )
      )
      const deletedLinks = { count: sweep.results.reduce((sum, r) => sum + r.count, 0) }

      if (deletedSessions.count > 0 || deletedLinks.count > 0 || deletedCounters.count > 0) {
        log.info('Portal session cleanup complete', {
          sessions: deletedSessions.count,
          magicLinks: deletedLinks.count,
          rateLimitCounters: deletedCounters.count,
        })
      }
    } catch (error) {
      log.error('Portal session cleanup failed', { err: error })
    }
  })
}

/** Deletes expired portal sessions, used magic links and spent rate-limit
 *  windows, daily at 02:00 UTC. */
export function cleanupPortalSessions() {
  const job = new CronJob('0 2 * * *', runCleanupPortalSessions)

  job.start()
}
