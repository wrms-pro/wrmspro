export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./lib/env')
    // Says so, once, if row-level security policies exist on a connection that
    // bypasses them. Nothing about a running application looks different in
    // that state -- the queries return the rows they always did -- so without
    // a line in the log the first sign is a breach. Advisory: the application
    // connects as exactly such a role today, and refusing to start would take
    // the product down over a control that is not yet switched on.
    const { warnIfConnectionBypassesRls } = await import('./lib/tenant-db')
    void warnIfConnectionBypassesRls()

    // Check single-instance guarantee on boot and log CRITICAL if another live replica is present.
    const { checkSingleInstanceHeartbeat } = await import('./lib/instance-guard')
    void checkSingleInstanceHeartbeat()

    // With an external scheduler driving /api/v1/cron/[job], the in-process
    // timers must stay off -- see lib/cron/jobs.ts for why both at once is
    // worse than either.
    const { shouldRunTimersInProcess } = await import('./lib/cron/jobs')
    if (!shouldRunTimersInProcess()) return

    const { isDemoMode } = await import('./lib/demo')
    const {
      checkLicenses,
      checkSubscriptions,
      processRecurringInvoices,
      cleanupPortalSessions,
      cleanupAuditLogs,
      processReportSchedules,
      processWebhookDeliveries,
      cleanupWebhookDeliveries,
      processIntegrationJobs,
      cleanupIntegrationLogs,
      startDemoResetCron,
      checkLowStock,
      checkDueReminders,
      processScheduledMessages,
      publishBlogCron,
    } = await import('./cronTasks')
    checkLicenses()
    checkSubscriptions()
    processRecurringInvoices()
    cleanupPortalSessions()
    cleanupAuditLogs()
    processReportSchedules()
    if (isDemoMode) {
      startDemoResetCron()
    }
    processWebhookDeliveries()
    cleanupWebhookDeliveries()
    processIntegrationJobs()
    cleanupIntegrationLogs()
    checkLowStock()
    checkDueReminders()
    processScheduledMessages()
    publishBlogCron()
  }
}
