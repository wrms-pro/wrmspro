import { CronJob } from 'cron'
import { db } from '@/lib/db'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'

/** Every line this job writes carries `job`, so one job can be isolated in a log search. */
const log = logger.child({ job: 'cleanup-audit-logs' })

/**
 * Audit log retention cleanup — runs daily at 03:00 UTC.
 *
 * Default retention: 365 days. Override with AUDIT_LOG_RETENTION_DAYS.
 *
 * The year comes from ISO 27002 A.8.15, which asks for a defined retention
 * period for logs and suggests at least one; many organisations keep two or
 * three. That is where the number is from and nothing more. **Having this job
 * is not conformance with anything.** A certification is an audited process
 * covering scope, risk assessment, a statement of applicability and dozens of
 * other controls, and this repository has none of that.
 *
 * Said plainly because a file citing a control number reads as a claim, and
 * this one had been noted as the only such reference in the codebase. Do not
 * repeat it in anything customer-facing.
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
