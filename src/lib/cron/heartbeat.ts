import { CronJob } from 'cron'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'

const log = logger.child({ job: 'heartbeat' })

/**
 * Emits health telemetry heartbeat for cloud operations.
 */
export async function runHeartbeat(): Promise<void> {
  await withJobLease(
    'heartbeat',
    async () => {
      try {
        const uptime = process.uptime()
        const memory = process.memoryUsage()
        log.info('Operational health heartbeat', {
          uptimeSeconds: Math.floor(uptime),
          heapUsedMb: Math.round(memory.heapUsed / 1024 / 1024),
          status: 'healthy',
        })
      } catch (error) {
        log.error('Heartbeat check failed', { err: error })
      }
    },
    60000 // 1-minute lease
  )
}

export function scheduleHeartbeat() {
  const job = new CronJob('*/5 * * * *', runHeartbeat)
  job.start()
}
