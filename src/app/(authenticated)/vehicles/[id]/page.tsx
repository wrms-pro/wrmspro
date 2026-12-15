import { getTranslations } from 'next-intl/server'
import { getVehicle } from '@/features/vehicles/Actions/vehicleActions'
import { getServiceRecordsPaginated } from '@/features/vehicles/Actions/serviceActions'
import { getNotesPaginated } from '@/features/vehicles/Actions/noteActions'
import { getSettings } from '@/features/settings/Actions/settingsActions'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { getVehiclePredictedMileage } from '@/features/vehicles/Actions/predictedMaintenanceActions'
import { getVehicleInspections } from '@/features/inspections/Actions/inspectionActions'
import { getVehicleQuotes } from '@/features/quotes/Actions/quoteActions'
import { getVehicleFindings } from '@/features/vehicles/Actions/findingActions'
import { getFeatures } from '@/lib/features'
import { getAuthContext } from '@/lib/get-auth-context'
import { withTenant } from '@/lib/tenant-db'
import { getTireSetsForVehicle } from '@/features/tire-hotel/Actions/tireJobActions'
import { listVehicleConditionMarks } from '@/features/condition-map/Actions/conditionMarkActions'
import { listMarkTypes } from '@/features/condition-map/Actions/markTypeActions'
import { VehicleDetailClient } from './vehicle-detail-client'
import { PageHeader } from '@/components/page-header'
import { ReadErrorFallback } from '@/components/read-error-fallback'
import { serialiseDecimals } from '@/lib/serialise-decimals'

/** Whether the AI assistant is on for this workshop: plan, switch and key. */
async function isAiEnabled(): Promise<boolean> {
  const authContext = await getAuthContext()
  const orgId = authContext?.organizationId
  if (!orgId) return false
  const [features, aiSettings] = await Promise.all([
    getFeatures(orgId),
    withTenant(orgId, (tx) =>
      tx.appSetting.findMany({
        where: {
          organizationId: orgId,
          key: { in: [SETTING_KEYS.AI_ENABLED, SETTING_KEYS.AI_API_KEY] },
        },
        select: { key: true, value: true },
      })
    ),
  ])
  const aiMap = Object.fromEntries(aiSettings.map((s) => [s.key, s.value]))
  return (
    features?.ai === true &&
    aiMap[SETTING_KEYS.AI_ENABLED] === 'true' &&
    !!aiMap[SETTING_KEYS.AI_API_KEY]
  )
}

export default async function VehicleDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const { id } = await params
  const sp = await searchParams

  const page = Number(sp.page) || 1
  const pageSize = Number(sp.pageSize) || 10
  const search = typeof sp.search === 'string' ? sp.search : ''
  const type = typeof sp.type === 'string' ? sp.type : 'all'

  const notesPage = Number(sp.notesPage) || 1
  const notesPageSize = Number(sp.notesPageSize) || 10
  const findingsPage = Number(sp.findingsPage) || 1
  const findingsPageSize = Number(sp.findingsPageSize) || 10

  // Every read the page needs goes out in this one wave. The full customer
  // list and the inspection templates are not among them any more: only the
  // Edit and New-inspection dialogs use them, so the client fetches them when
  // one opens. The customer list was also unbounded -- every customer of the
  // workshop, on every vehicle page view.
  // The mileage
  // prediction and the AI check used to be awaited afterwards, one after the
  // other, and the settings were two separate transactions: from Lambda to RDS
  // each extra wave is a full transaction's worth of round trips on the
  // critical path of opening a vehicle.
  const [
    result,
    serviceResult,
    notesResult,
    settingsResult,
    inspectionsResult,
    quotesResult,
    findingsResult,
    tireSetsResult,
    predResult,
    aiEnabled,
    conditionMarksResult,
    markTypesResult,
  ] = await Promise.all([
    getVehicle(id),
    getServiceRecordsPaginated(id, { page, pageSize, search, type }),
    getNotesPaginated(id, { page: notesPage, pageSize: notesPageSize }),
    getSettings([
      SETTING_KEYS.CURRENCY_CODE,
      SETTING_KEYS.UNIT_SYSTEM,
      SETTING_KEYS.PREDICTED_MAINTENANCE_ENABLED,
      SETTING_KEYS.MAINTENANCE_SERVICE_INTERVAL,
      SETTING_KEYS.MAINTENANCE_APPROACHING_THRESHOLD,
    ]),
    getVehicleInspections(id),
    getVehicleQuotes(id),
    getVehicleFindings(id, { page: findingsPage, pageSize: findingsPageSize }),
    getTireSetsForVehicle(id),
    getVehiclePredictedMileage(id),
    isAiEnabled(),
    listVehicleConditionMarks(id),
    listMarkTypes(),
  ])

  if (!result.success || !result.data) {
    const notFoundLabel = (await getTranslations('vehicles.detail'))('notFound')
    return (
      <>
        <PageHeader />
        <ReadErrorFallback
          message={result.error || notFoundLabel}
          errorClass={result.errorClass ?? (result.success ? 'NOT_FOUND' : 'READ_FAILED')}
          reference={result.reference}
        />
      </>
    )
  }

  const paginatedServices =
    serviceResult.success && serviceResult.data
      ? serviceResult.data
      : { records: [], total: 0, page: 1, pageSize: 10, totalPages: 0 }

  const paginatedNotes =
    notesResult.success && notesResult.data
      ? notesResult.data
      : { records: [], total: 0, page: 1, pageSize: 10, totalPages: 0 }

  const paginatedFindings =
    findingsResult.success && findingsResult.data
      ? findingsResult.data
      : { records: [], total: 0, page: 1, pageSize: 10, totalPages: 0 }

  const currencySettings = settingsResult.success && settingsResult.data ? settingsResult.data : {}
  const currencyCode = currencySettings[SETTING_KEYS.CURRENCY_CODE] || 'AUD'
  const unitSystem = (currencySettings[SETTING_KEYS.UNIT_SYSTEM] || 'metric') as
    | 'metric'
    | 'imperial'

  const maintenanceSettings = currencySettings
  const maintenanceEnabled =
    maintenanceSettings[SETTING_KEYS.PREDICTED_MAINTENANCE_ENABLED] === 'true'
  const serviceInterval = parseInt(
    maintenanceSettings[SETTING_KEYS.MAINTENANCE_SERVICE_INTERVAL] || '15000',
    10
  )

  let predictionData: {
    predictedMileage: number
    avgPerDay: number
    lastServiceMileage: number
    serviceInterval: number
    mileageSinceLastService: number
    status: 'overdue' | 'approaching' | 'ok' | null
    maintenanceDismissed: boolean
    confidencePercent: number
  } | null = null

  if (predResult.success && predResult.data) {
    const p = predResult.data
    const mileageSinceLastService = p.predictedMileage - p.lastServiceMileage

    let status: 'overdue' | 'approaching' | 'ok' | null = null
    if (maintenanceEnabled) {
      const approachingThreshold = parseInt(
        maintenanceSettings[SETTING_KEYS.MAINTENANCE_APPROACHING_THRESHOLD] || '1000',
        10
      )
      status = 'ok'
      if (mileageSinceLastService >= serviceInterval) {
        status = 'overdue'
      } else if (mileageSinceLastService >= serviceInterval - approachingThreshold) {
        status = 'approaching'
      }
    }

    predictionData = {
      predictedMileage: p.predictedMileage,
      avgPerDay: p.avgPerDay,
      lastServiceMileage: p.lastServiceMileage,
      serviceInterval,
      mileageSinceLastService,
      status,
      maintenanceDismissed: result.data.maintenanceDismissed,
      confidencePercent: p.confidencePercent,
    }
  }

  return (
    <>
      <PageHeader />
      <div className="flex flex-1 flex-col gap-4 p-4 pt-0">
        <VehicleDetailClient
          vehicle={serialiseDecimals(result.data)}
          paginatedServices={serialiseDecimals(paginatedServices)}
          paginatedNotes={paginatedNotes}
          serviceSearch={search}
          serviceRecordType={type}
          currencyCode={currencyCode}
          unitSystem={unitSystem}
          predictionData={predictionData}
          inspections={
            inspectionsResult.success && inspectionsResult.data ? inspectionsResult.data : []
          }
          quotes={
            quotesResult.success && quotesResult.data ? serialiseDecimals(quotesResult.data) : []
          }
          aiEnabled={aiEnabled}
          paginatedFindings={paginatedFindings}
          tireSets={tireSetsResult.success && tireSetsResult.data ? tireSetsResult.data : []}
          conditionMarks={
            conditionMarksResult.success && conditionMarksResult.data
              ? conditionMarksResult.data
              : []
          }
          markTypes={markTypesResult.success && markTypesResult.data ? markTypesResult.data : []}
        />
      </div>
    </>
  )
}
