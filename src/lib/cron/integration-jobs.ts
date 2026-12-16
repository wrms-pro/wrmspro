import { CronJob } from 'cron'
import {
  recoverStuckIntegrationJobs,
  runDueIntegrationJobs,
} from '@/features/integrations/Lib/jobs'
import { pruneExpiredIntegrationLogs } from '@/features/integrations/Lib/connections'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'

const log = logger.child({ job: 'integration-jobs' })

export async function runIntegrationJobs(): Promise<void> {
  await withJobLease('integration-jobs', async () => {
    try {
      const recovered = await recoverStuckIntegrationJobs()
      if (recovered > 0) {
        log.info('Recovered stuck integration jobs', { recovered })
      }
      const processed = await runDueIntegrationJobs(50)
      if (processed > 0) {
        log.info('Processed integration jobs', { processed })
      }
    } catch (err) {
      log.error('Integration job processor failed', { err })
    }
  })
}

export async function runCleanupIntegrationLogs(): Promise<void> {
  await withJobLease('integration-logs-cleanup', async () => {
    try {
      const deleted = await pruneExpiredIntegrationLogs(30)
      if (deleted > 0) {
        log.info('Pruned expired integration logs', { deleted })
      }
    } catch (err) {
      log.error('Integration log cleanup failed', { err })
    }
  })
}

export function processIntegrationJobs() {
  const job = new CronJob('* * * * *', runIntegrationJobs)
  job.start()
  log.info('Integration job processor started', { schedule: 'every minute' })
}

export function cleanupIntegrationLogs() {
  const job = new CronJob('35 3 * * *', runCleanupIntegrationLogs)
  job.start()
}
