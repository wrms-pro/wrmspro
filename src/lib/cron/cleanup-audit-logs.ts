import { CronJob } from 'cron'
import { db } from '@/lib/db'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'

/** Every line this job writes carries `job`, so one job can be isolated in a log search. */
const log = logger.child({ job: 'cleanup-audit-logs' })

/**
 * Audit log retention cleanup — runs daily at 03:00 UTC.
 *
 * ISO 27001/27002 (A.8.15) requires a defined retention policy for audit logs.
 * Default retention: 365 days (1 year). Override with AUDIT_LOG_RETENTION_DAYS env var.
 * ISO recommends minimum 1 year; many organizations retain for 2-3 years.
 */
export function cleanupAuditLogs() {
  const job = new CronJob('0 3 * * *', async () => {
    await withJobLease('cleanup-audit-logs', async () => {
      try {
        const parsed = parseInt(process.env.AUDIT_LOG_RETENTION_DAYS || '365', 10)
        const retentionDays = Number.isFinite(parsed) && parsed > 0 ? parsed : 365
        const cutoff = new Date()
        cutoff.setDate(cutoff.getDate() - retentionDays)

        const result = await db.auditLog.deleteMany({
          where: { timestamp: { lt: cutoff } },
        })

        if (result.count > 0) {
          log.info('Audit log cleanup complete', { deleted: result.count, retentionDays })
        }
      } catch (error) {
        log.error('Audit log cleanup failed', { err: error })
      }
    })
  })

  job.start()
}
