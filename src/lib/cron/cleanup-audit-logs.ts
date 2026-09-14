import { CronJob } from 'cron'
import { logger } from '@/lib/logger'
import { withPlatformScope, withTenant } from '@/lib/tenant-db'
import { forEachOrganization } from './for-each-organization'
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
 *
 * ## Two passes, because audit rows come in two kinds
 *
 * Most belong to a workshop and are deleted under its tenant, one workshop at
 * a time (ADR-014 class 3). Some have no organisation at all — failed logins
 * for unknown emails, super-admin platform actions, account deletions — and
 * the tenant policy can no more delete those than it can insert them. They get
 * their own pass under `withPlatformScope`.
 *
 * Missing the second pass would not have failed anything. It would have left
 * the tenant-less rows accumulating forever while the log line said the
 * cleanup was complete, which is the failure mode this whole exercise keeps
 * running into: a number that looks right because it counted the wrong thing.
 */
export async function pruneAuditLogs(now: Date = new Date()): Promise<number> {
  const parsed = parseInt(process.env.AUDIT_LOG_RETENTION_DAYS || '365', 10)
  const retentionDays = Number.isFinite(parsed) && parsed > 0 ? parsed : 365
  const cutoff = new Date(now)
  cutoff.setDate(cutoff.getDate() - retentionDays)

  const sweep = await forEachOrganization('cleanup-audit-logs', (organizationId) =>
    withTenant(organizationId, async (tx) => {
      const result = await tx.auditLog.deleteMany({
        where: { organizationId, timestamp: { lt: cutoff } },
      })
      return result.count
    })
  )

  const tenantRows = sweep.results.reduce((total, deleted) => total + deleted, 0)

  const platformRows = await withPlatformScope(async (tx) => {
    const result = await tx.auditLog.deleteMany({
      where: { organizationId: null, timestamp: { lt: cutoff } },
    })
    return result.count
  })

  const deleted = tenantRows + platformRows
  if (deleted > 0) {
    log.info('Audit log cleanup complete', {
      deleted,
      tenantRows,
      platformRows,
      retentionDays,
    })
  }
  return deleted
}

/** One tick of the job, callable by the timer below or over HTTP (see cron/jobs.ts). */
export async function runCleanupAuditLogs(): Promise<void> {
  await withJobLease('cleanup-audit-logs', async () => {
    try {
      await pruneAuditLogs()
    } catch (error) {
      log.error('Audit log cleanup failed', { err: error })
    }
  })
}

export function cleanupAuditLogs() {
  const job = new CronJob('0 3 * * *', runCleanupAuditLogs)

  job.start()
}
