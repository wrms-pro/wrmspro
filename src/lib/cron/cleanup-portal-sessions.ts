import { CronJob } from 'cron'
import { db } from '@/lib/db'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'

/** Every line this job writes carries `job`, so one job can be isolated in a log search. */
const log = logger.child({ job: 'cleanup-portal-sessions' })

/** Deletes expired portal sessions and used magic links daily at 02:00 UTC */
export function cleanupPortalSessions() {
  const job = new CronJob('0 2 * * *', async () => {
    await withJobLease('cleanup-portal-sessions', async () => {
      try {
        const now = new Date()

        const [deletedSessions, deletedLinks] = await Promise.all([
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
        ])

        if (deletedSessions.count > 0 || deletedLinks.count > 0) {
          log.info('Portal session cleanup complete', {
            sessions: deletedSessions.count,
            magicLinks: deletedLinks.count,
          })
        }
      } catch (error) {
        log.error('Portal session cleanup failed', { err: error })
      }
    })
  })

  job.start()
}
