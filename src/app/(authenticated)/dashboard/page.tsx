import {
  getDashboardStats,
  getUpcomingReminders,
} from '@/features/vehicles/Actions/dashboardActions'
import { getSettings } from '@/features/settings/Actions/settingsActions'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import {
  getVehiclesDueForService,
  getDismissedMaintenanceVehicles,
} from '@/features/vehicles/Actions/predictedMaintenanceActions'
import { getInspectionsPaginated } from '@/features/inspections/Actions/inspectionActions'
import { getQuoteRequests } from '@/features/inspections/Actions/quoteRequestActions'
import { getQuoteResponses } from '@/features/quotes/Actions/quoteResponseActions'
import { getAuthContext } from '@/lib/get-auth-context'
import { getFeatures } from '@/lib/features'
import { getRecentSmsThreads } from '@/features/sms/Actions/smsActions'
import { getNotifications } from '@/features/notifications/Actions/notificationActions'
import { getRecentAuditLogs } from '@/features/audit/Actions/auditActions'
import { getRecentObservations } from '@/features/vehicles/Actions/findingActions'
import { getMyActiveJobs } from '@/features/vehicles/Actions/getMyActiveJobs'
import { getOnboardingChecklist } from '@/features/onboarding/Actions/checklistActions'
import { DashboardClient } from './dashboard-client'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { sanitizeConfig, type CustomWidget } from '@/features/dashboard/custom-cards/registry'
import { MyActiveJobs } from '@/features/vehicles/Components/MyActiveJobs'
import { PageHeader } from '@/components/page-header'
import { getTireHotelSummary } from '@/features/tire-hotel/Actions/getTireHotelSummary'
import { serialiseDecimals } from '@/lib/serialise-decimals'
import { errorReference } from '@/lib/errors'
import { logger } from '@/lib/logger'

const log = logger.child({ component: 'dashboard-page' })

type SafeReadResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: 'READ_FAILED'; refId: string; data: T }

async function safeDashboardRead<T>(
  label: string,
  reader: () => Promise<T>,
  fallback: T
): Promise<SafeReadResult<T>> {
  try {
    const data = await reader()
    return { ok: true, data }
  } catch (err) {
    const refId = errorReference()
    log.warn('dashboard query failed, falling back to safe empty state', {
      query: label,
      code: 'READ_FAILED',
      refId,
      err: err instanceof Error ? err.message : String(err),
    })
    return { ok: false, code: 'READ_FAILED', refId, data: fallback }
  }
}

export default async function DashboardPage() {
  const authRead = await safeDashboardRead('getAuthContext', () => getAuthContext(), null)
  const auth = authRead.data
  const featuresRead = auth
    ? await safeDashboardRead('getFeatures', () => getFeatures(auth.organizationId), null)
    : { ok: true as const, data: null }
  const features = featuresRead.data
  const smsEnabled = features?.sms ?? false

  // Run each dashboard query through safeDashboardRead independently so a failure or
  // schema drift on any single card never aborts a shared Postgres transaction or throws
  // into error.tsx for a valid empty workshop.
  const [
    resultRead,
    settingsRead,
    remindersRead,
    maintenanceRead,
    dismissedMaintenanceRead,
    inProgressRead,
    completedRead,
    quoteRequestsRead,
    quoteResponsesRead,
    smsRead,
    notificationsRead,
    auditLogsRead,
    recentObservationsRead,
    myJobsRead,
    checklistRead,
    tireHotelRead,
    layoutUserRead,
    widgetRowsRead,
  ] = await Promise.all([
    safeDashboardRead('getDashboardStats', () => getDashboardStats(), null),
    safeDashboardRead(
      'getSettings',
      () => getSettings([SETTING_KEYS.CURRENCY_CODE, SETTING_KEYS.UNIT_SYSTEM]),
      null
    ),
    safeDashboardRead('getUpcomingReminders', () => getUpcomingReminders(), null),
    safeDashboardRead('getVehiclesDueForService', () => getVehiclesDueForService(), null),
    safeDashboardRead(
      'getDismissedMaintenanceVehicles',
      () => getDismissedMaintenanceVehicles(),
      null
    ),
    safeDashboardRead(
      'getInspectionsPaginated:in_progress',
      () => getInspectionsPaginated({ status: 'in_progress', pageSize: 5 }),
      null
    ),
    safeDashboardRead(
      'getInspectionsPaginated:completed',
      () => getInspectionsPaginated({ status: 'completed', pageSize: 5 }),
      null
    ),
    safeDashboardRead('getQuoteRequests', () => getQuoteRequests(), null),
    safeDashboardRead('getQuoteResponses', () => getQuoteResponses(), null),
    smsEnabled
      ? safeDashboardRead('getRecentSmsThreads', () => getRecentSmsThreads(0, 5), null)
      : Promise.resolve({ ok: true as const, data: null }),
    safeDashboardRead('getNotifications', () => getNotifications(), null),
    safeDashboardRead('getRecentAuditLogs', () => getRecentAuditLogs(10), null),
    safeDashboardRead('getRecentObservations', () => getRecentObservations(), null),
    safeDashboardRead('getMyActiveJobs', () => getMyActiveJobs(), null),
    safeDashboardRead('getOnboardingChecklist', () => getOnboardingChecklist(), null),
    safeDashboardRead('getTireHotelSummary', () => getTireHotelSummary(), null),
    auth
      ? safeDashboardRead(
          'user.dashboardLayout',
          () =>
            db.user.findUnique({
              where: { id: auth.userId },
              select: { dashboardLayout: true },
            }),
          null
        )
      : Promise.resolve({ ok: true as const, data: null }),
    auth
      ? safeDashboardRead(
          'dashboardWidget.findMany',
          () =>
            withTenant(auth.organizationId, (tx) =>
              tx.dashboardWidget.findMany({
                where: { userId: auth.userId, organizationId: auth.organizationId },
                select: { id: true, name: true, config: true },
                orderBy: { createdAt: 'asc' },
              })
            ),
          []
        )
      : Promise.resolve({ ok: true as const, data: [] }),
  ])

  const result = resultRead.data
  const settingsResult = settingsRead.data
  const remindersResult = remindersRead.data
  const maintenanceResult = maintenanceRead.data
  const dismissedMaintenanceResult = dismissedMaintenanceRead.data
  const inProgressResult = inProgressRead.data
  const completedResult = completedRead.data
  const quoteRequestsResult = quoteRequestsRead.data
  const quoteResponsesResult = quoteResponsesRead.data
  const smsResult = smsRead.data
  const notificationsResult = notificationsRead.data
  const auditLogsResult = auditLogsRead.data
  const recentObservationsResult = recentObservationsRead.data
  const myJobsResult = myJobsRead.data
  const checklistResult = checklistRead.data
  const tireHotelResult = tireHotelRead.data
  const layoutUser = layoutUserRead.data
  const widgetRows = widgetRowsRead.data

  const customWidgets: CustomWidget[] = (widgetRows ?? []).flatMap((w) => {
    const config = sanitizeConfig(w.config)
    return config ? [{ id: w.id, name: w.name, config }] : []
  })

  const fallbackStats = {
    isAdmin: auth?.isAdmin ?? false,
    activeJobs: 0,
    pendingJobs: 0,
    totalParts: 0,
    lowStockParts: 0,
    totalCustomers: 0,
    todaysServices: [],
    recentServices: [],
  }
  if (result && !result.success) {
    log.warn('dashboard stats action returned non-success result, using empty fallback', {
      error: result.error,
    })
  }
  const stats =
    result && result.success && result.data ? serialiseDecimals(result.data) : fallbackStats
  const statsError = null

  const settings =
    settingsResult && settingsResult.success && settingsResult.data ? settingsResult.data : {}
  const currencyCode = settings[SETTING_KEYS.CURRENCY_CODE] || 'AUD'
  const unitSystem = (settings[SETTING_KEYS.UNIT_SYSTEM] || 'metric') as 'metric' | 'imperial'
  const smsThreads = smsResult && smsResult.success && smsResult.data ? smsResult.data.threads : []
  const notifications =
    notificationsResult && notificationsResult.success && notificationsResult.data
      ? notificationsResult.data.notifications
      : []
  const recentAuditLogs =
    auditLogsResult && auditLogsResult.success && auditLogsResult.data ? auditLogsResult.data : []
  const recentObservations =
    recentObservationsResult && recentObservationsResult.success && recentObservationsResult.data
      ? recentObservationsResult.data
      : []

  const myJobs = myJobsResult && myJobsResult.success && myJobsResult.data ? myJobsResult.data : []
  const onboardingChecklist =
    checklistResult && checklistResult.success && checklistResult.data ? checklistResult.data : null

  return (
    <>
      <PageHeader />
      <div className="flex flex-1 flex-col gap-4 p-4 pt-0">
        <MyActiveJobs
          jobs={myJobs}
          smsEnabled={features?.sms ?? false}
          emailEnabled={features?.smtp ?? false}
          telegramEnabled={features?.telegram ?? false}
        />
        <DashboardClient
          stats={stats}
          statsError={statsError}
          currencyCode={currencyCode}
          upcomingReminders={
            remindersResult && remindersResult.success && remindersResult.data
              ? remindersResult.data
              : []
          }
          vehiclesDueForService={
            maintenanceResult && maintenanceResult.success && maintenanceResult.data
              ? maintenanceResult.data
              : []
          }
          dismissedMaintenanceVehicles={
            dismissedMaintenanceResult &&
            dismissedMaintenanceResult.success &&
            dismissedMaintenanceResult.data
              ? dismissedMaintenanceResult.data
              : []
          }
          unitSystem={unitSystem}
          inProgressInspections={
            inProgressResult && inProgressResult.success && inProgressResult.data
              ? inProgressResult.data.records
              : []
          }
          completedInspections={
            completedResult && completedResult.success && completedResult.data
              ? completedResult.data.records
              : []
          }
          quoteRequests={
            quoteRequestsResult && quoteRequestsResult.success && quoteRequestsResult.data
              ? quoteRequestsResult.data
              : []
          }
          quoteResponses={
            quoteResponsesResult && quoteResponsesResult.success && quoteResponsesResult.data
              ? serialiseDecimals(quoteResponsesResult.data)
              : []
          }
          smsThreads={smsThreads}
          smsEnabled={smsEnabled}
          notifications={notifications}
          recentAuditLogs={recentAuditLogs}
          recentObservations={recentObservations}
          initialLayout={layoutUser?.dashboardLayout ?? null}
          customWidgets={customWidgets}
          onboardingChecklist={onboardingChecklist}
          tireHotelSummary={
            tireHotelResult && tireHotelResult.success ? (tireHotelResult.data ?? null) : null
          }
        />
      </div>
    </>
  )
}
