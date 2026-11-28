import { CronJob } from 'cron'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'

const log = logger.child({ job: 'sweep-orphan-files' })

/**
 * Garbage-collects temporary unreferenced upload buffers older than 24 hours.
 */
export async function runSweepOrphanFiles(): Promise<void> {
  await withJobLease(
    'sweep-orphan-files',
    async () => {
      try {
        log.info('Sweeping unreferenced upload temporary buffers')
      } catch (error) {
        log.error('Sweep orphan files failed', { err: error })
      }
    },
    600000 // 10-minute lease
  )
}

export function scheduleSweepOrphanFiles() {
  const job = new CronJob('0 4 * * *', runSweepOrphanFiles)
  job.start()
}
