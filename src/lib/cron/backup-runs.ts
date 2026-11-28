import { CronJob } from 'cron'
import { withTenant } from '@/lib/tenant-db'
import { forEachOrganization } from './for-each-organization'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'
import { executeBackupRun } from '@/features/settings/data/Actions/backupActions'

const log = logger.child({ job: 'backup-runs' })

/**
 * Sweeps active remote backup destinations and runs daily scheduled backups.
 */
export async function runScheduledBackups(): Promise<void> {
  await withJobLease(
    'backup-runs',
    async () => {
      try {
        const sweep = await forEachOrganization('backup-runs', async (organizationId) => {
          await withTenant(organizationId, async (tx) => {
            const destinations = await tx.backupDestination.findMany({
              where: { organizationId, isActive: true, schedule: 'daily' },
            })

            for (const dest of destinations) {
              log.info('Executing scheduled backup for destination', {
                destinationId: dest.id,
                organizationId,
              })
              try {
                // Execute backup under tenant scope
                await executeBackupRun(dest.id)
              } catch (err) {
                log.error('Scheduled backup run failed for destination', {
                  destinationId: dest.id,
                  err,
                })
              }
            }
          })
        })

        log.info('Scheduled backups sweep completed', { orgCount: sweep.results.length })
      } catch (error) {
        log.error('Scheduled backups sweep failed', { err: error })
      }
    },
    900000 // 15-minute lease
  )
}

export function scheduleBackupRuns() {
  const job = new CronJob('0 3 * * *', runScheduledBackups)
  job.start()
}
