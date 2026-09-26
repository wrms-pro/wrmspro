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

      // Rate-limit windows have no organisation at all, so they stay one
      // statement. Short-lived rows nothing reads once they have expired;
      // swept here rather than in their own job, because a job that only
      // deletes yesterday's counters does not earn a schedule of its own.
      const deletedCounters = await db.rateLimitCounter.deleteMany({
        where: { expiresAt: { lt: now } },
      })

      // Sessions and magic links are tenant-owned, so this is per workshop.
      // ADR-014 class 3, resolved by iterating rather than by an exempt
      // connection -- the same treatment every other sweep gets, which keeps
      // the tenancy gate able to prove nothing here crosses workshops.
      const sweep = await forEachOrganization('cleanup-portal-sessions', (organizationId) =>
        withTenant(organizationId, async (tx) => {
          const sessions = await tx.customerSession.deleteMany({
            where: { organizationId, expiresAt: { lt: now } },
          })
          const links = await tx.customerMagicLink.deleteMany({
            where: {
              organizationId,
              OR: [{ expiresAt: { lt: now } }, { usedAt: { not: null } }],
            },
          })
          return { sessions: sessions.count, links: links.count }
        })
      )
      const deletedSessions = { count: sweep.results.reduce((sum, r) => sum + r.sessions, 0) }
      const deletedLinks = { count: sweep.results.reduce((sum, r) => sum + r.links, 0) }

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
