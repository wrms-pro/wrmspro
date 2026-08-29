import { CronJob } from 'cron'
import { db } from '@/lib/db'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'

/** Every line this job writes carries `job`, so one job can be isolated in a log search. */
const log = logger.child({ job: 'cleanup-portal-sessions' })

/** Deletes expired portal sessions, used magic links and spent rate-limit
 *  windows, daily at 02:00 UTC. */
export function cleanupPortalSessions() {
  const job = new CronJob('0 2 * * *', async () => {
    await withJobLease('cleanup-portal-sessions', async () => {
      try {
        const now = new Date()

        const [deletedSessions, deletedLinks, deletedCounters] = await Promise.all([
          db.customerSession.deleteMany({
            where: { expiresAt: { lt: now } },
          }),
          db.customerMagicLink.deleteMany({
            where: {
              OR: [
                { expiresAt: { lt: now } },
                { usedAt: { not: null } },
              ],
            },
          }),
          // Rate-limit windows are the same kind of thing as the two above:
          // short-lived rows nothing reads once they have expired. Swept here
          // rather than in their own job, because a job that only deletes
          // yesterday's counters does not earn a schedule of its own.
          db.rateLimitCounter.deleteMany({
            where: { expiresAt: { lt: now } },
          }),
        ])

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
  })

  job.start()
}
