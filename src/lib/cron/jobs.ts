import { isDemoMode } from '@/lib/demo'
import { cleanupExpiredReports } from '@/features/status-reports/Actions/cleanupExpiredReports'
import { runCheckLicenses } from './check-licenses'
import { runCheckSubscriptions } from './check-subscriptions'
import { runCleanupAuditLogs } from './cleanup-audit-logs'
import { runCleanupPortalSessions } from './cleanup-portal-sessions'
import { runDemoReset } from './demo-reset'
import { runCleanupIntegrationLogs, runIntegrationJobs } from './integration-jobs'
import { runLowStockAlerts } from './low-stock-alerts'
import { runRecurringInvoices } from './recurring-invoices'
import { runDueReminders } from './reminder-alerts'
import { runReportSchedules } from './report-schedules'
import { runScheduledMessages } from './scheduled-messages'
import { runCleanupWebhookDeliveries, runWebhookDeliveries } from './webhook-deliveries'
import { runWorkshopHolidays } from './workshop-holidays'
import { runAppointmentNotifications } from './appointment-notifications'
import { runScheduledBackups } from './backup-runs'
import { runHeartbeat } from './heartbeat'
import { runSweepOrphanFiles } from './sweep-orphan-files'
import { runDailyBlogPublish } from './publish-blog'

/**
 * Every scheduled job, by name, with the schedule it expects.
 *
 * Two things drive these. In-process timers in instrumentation.ts (the
 * default, and all there was), and the HTTP route at /api/v1/cron/[job],
 * which exists so an external scheduler can drive them instead.
 *
 * The in-process timers are the wrong tool on Amplify. Each Lambda container
 * starts its own thirteen timers on cold start, they run only while that
 * container happens to be warm, and a container that is frozen between
 * requests fires nothing -- so on a quiet evening the minute-by-minute jobs
 * (scheduled messages, webhook retries) simply do not run, and on a busy one
 * every warm container runs them at once (the job lease is what stops that
 * doing damage). An EventBridge Scheduler rule per row of this table, POSTing
 * to the route with CRON_SECRET, runs each job exactly when its schedule says.
 * docs/operations/scheduled-jobs.md has the commands.
 *
 * Every run function takes its own job lease, so a timer tick and an HTTP
 * trigger arriving together still run the job once.
 */
export type CronJobName = keyof typeof CRON_JOBS

export const CRON_JOBS = {
  'scheduled-messages': { schedule: '* * * * *', run: runScheduledMessages },
  'webhook-deliveries': { schedule: '* * * * *', run: runWebhookDeliveries },
  'integration-jobs': { schedule: '* * * * *', run: runIntegrationJobs },
  'cleanup-integration-logs': { schedule: '35 3 * * *', run: runCleanupIntegrationLogs },
  'recurring-invoices': { schedule: '0 * * * *', run: runRecurringInvoices },
  'report-schedules': { schedule: '0 * * * *', run: runReportSchedules },
  'low-stock-alerts': { schedule: '15 * * * *', run: runLowStockAlerts },
  'reminder-alerts': { schedule: '25 * * * *', run: runDueReminders },
  'check-licenses': { schedule: '0 0 * * *', run: runCheckLicenses },
  'check-subscriptions': { schedule: '0 1 * * *', run: runCheckSubscriptions },
  'cleanup-portal-sessions': { schedule: '0 2 * * *', run: runCleanupPortalSessions },
  'cleanup-audit-logs': { schedule: '0 3 * * *', run: runCleanupAuditLogs },
  'cleanup-webhook-deliveries': { schedule: '30 3 * * *', run: runCleanupWebhookDeliveries },
  'workshop-holidays': { schedule: '0 2 * * *', run: runWorkshopHolidays },
  'appointment-notifications': { schedule: '*/30 * * * *', run: runAppointmentNotifications },
  'backup-runs': { schedule: '0 3 * * *', run: runScheduledBackups },
  'sweep-orphan-files': { schedule: '0 4 * * *', run: runSweepOrphanFiles },
  'publish-blog': { schedule: '0 6 * * *', run: runDailyBlogPublish },
  heartbeat: { schedule: '*/5 * * * *', run: runHeartbeat },
  'cleanup-status-reports': {
    schedule: '0 4 * * *',
    run: async () => {
      await cleanupExpiredReports()
    },
  },
  'demo-reset': {
    schedule: '0 */3 * * *',
    // Only the public demo resets itself; anywhere else this is a no-op.
    run: async () => {
      if (isDemoMode) await runDemoReset()
    },
  },
} as const

export function isCronJobName(value: string): value is CronJobName {
  return Object.hasOwn(CRON_JOBS, value)
}

/**
 * Whether this process should run the timers itself.
 *
 * `WRMS_CRON_MODE=external` says an outside scheduler calls the HTTP route,
 * so the process must not also tick -- otherwise every warm container and
 * the scheduler all compete for the same lease every minute. Unset, the
 * timers run as they always have, so nothing changes until the schedules
 * exist.
 */
export function shouldRunTimersInProcess(): boolean {
  return process.env.WRMS_CRON_MODE !== 'external'
}
