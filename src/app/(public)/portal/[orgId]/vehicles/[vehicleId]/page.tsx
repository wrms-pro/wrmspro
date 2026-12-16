import { PortalShell } from '@/features/portal/Components/PortalShell'
import {
  getPortalVehicleDetail,
  getPortalVehicleTires,
} from '@/features/portal/Actions/portalActions'
import { AppCard } from '@/components/app-card'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ClipboardCheck, Download, Wrench, CircleDot } from 'lucide-react'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { withTenant } from '@/lib/tenant-db'
import { getWarrantyStatus, type WarrantyStatus } from '@/lib/warranty'
import { getPortalDateFormatter } from '@/features/portal/Lib/portalDates'
import { loadPortalLook } from '@/features/portal/Lib/portalLook.server'

const warrantyBadgeStyles: Record<WarrantyStatus, string> = {
  active: 'bg-success/10 text-success/30 dark:text-success',
  expiring: 'bg-warning/10 text-warning/30 dark:text-warning',
  expired: 'bg-destructive text-destructive-text dark:bg-destructive/30 dark:text-destructive-text',
  none: 'bg-muted text-muted-foreground',
}

export default async function PortalVehicleDetailPage({
  params,
}: {
  params: Promise<{ orgId: string; vehicleId: string }>
}) {
  const { orgId, vehicleId } = await params
  const formatPortalDate = await getPortalDateFormatter(orgId)
  const t = await getTranslations('portal.vehicles')
  const tInvoices = await getTranslations('portal.invoices')
  const tWarranty = await getTranslations('vehicles.services.warranty.status')
  const [result, tiresRes, workshopSettings, look] = await Promise.all([
    getPortalVehicleDetail(vehicleId),
    getPortalVehicleTires(vehicleId).catch(() => null),
    withTenant(orgId, (tx) =>
      tx.appSetting.findMany({
        where: {
          organizationId: orgId,
          key: { in: ['workshop.serviceType', 'workshop.unitSystem'] },
        },
        select: { key: true, value: true },
      })
    ),
    loadPortalLook(orgId),
  ])
  const tires = tiresRes?.success ? (tiresRes.data ?? []) : []
  const setting = (key: string) => workshopSettings.find((s) => s.key === key)?.value
  // Automotive workshop
  // The workshop's own unit, as everywhere else in the app. This said "mi"
  // whatever the workshop had chosen, so customers of a metric workshop saw
  // their odometer in miles.
  const distanceUnit = (setting('workshop.unitSystem') || 'metric') === 'imperial' ? 'mi' : 'km'

  if (!result.success || !result.data) {
    return (
      <PortalShell orgId={orgId}>
        <p className="text-muted-foreground">{result.error ?? t('vehicleNotFound')}</p>
      </PortalShell>
    )
  }

  const v = result.data

  return (
    <PortalShell orgId={orgId}>
      <div className="space-y-6">
        {/* Vehicle info header */}
        <div className="flex items-start gap-4">
          <div>
            <h1 className="text-2xl font-bold">
              {v.year} {v.make} {v.model}
            </h1>
            <div className="mt-1 flex flex-wrap gap-3 text-sm text-muted-foreground">
              {v.licensePlate && <span>{t('plate', { plate: v.licensePlate })}</span>}
              {v.vin && <span>{t('vin', { vin: v.vin })}</span>}
              {v.mileage > 0 && (
                <span>
                  {v.mileage.toLocaleString()} {distanceUnit}
                </span>
              )}
              {v.color && <span>{v.color}</span>}
            </div>
          </div>
        </div>

        <Tabs defaultValue="service-history">
          <TabsList>
            <TabsTrigger value="service-history">
              {t('serviceHistory', { count: v.serviceRecords.length })}
            </TabsTrigger>
            <TabsTrigger value="inspections">
              {t('inspectionsTab', { count: v.inspections.length })}
            </TabsTrigger>
            {look.showTires && tires.length > 0 && (
              <TabsTrigger value="tires">Stored Tyres ({tires.length})</TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="service-history" className="mt-4">
            <AppCard
              icon={Wrench}
              title={t('serviceHistoryTitle')}
              badge={v.serviceRecords.length || undefined}
              contentClassName="p-0"
            >
              {v.serviceRecords.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {t('noServiceRecords')}
                </p>
              ) : (
                <div className="divide-y">
                  {v.serviceRecords.map((sr) => (
                    <div
                      key={sr.id}
                      className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {sr.invoiceNumber ? `#${sr.invoiceNumber} - ` : ''}
                          {sr.title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatPortalDate(sr.startDateTime ?? sr.serviceDate)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <Badge variant="outline">{sr.status}</Badge>
                        {(() => {
                          const ws = getWarrantyStatus(
                            sr.warrantyExpiresAt,
                            sr.warrantyMileage,
                            sr.mileage,
                            v.mileage
                          )
                          return ws !== 'none' ? (
                            <Badge
                              variant="outline"
                              className={`text-xs ${warrantyBadgeStyles[ws]}`}
                            >
                              {tWarranty(ws)}
                            </Badge>
                          ) : null
                        })()}
                        <span className="text-sm font-medium">${sr.totalAmount.toFixed(2)}</span>
                        {sr.publicToken && (
                          <Link
                            href={`/share/invoice/${orgId}/${sr.publicToken}`}
                            className="text-xs text-brand-text hover:underline"
                          >
                            {t('view')}
                          </Link>
                        )}
                        <a
                          href={`/portal/${orgId}/invoices/${sr.id}/pdf`}
                          download
                          className="inline-flex items-center gap-1 text-xs text-brand-text hover:underline"
                        >
                          <Download className="h-3.5 w-3.5" />
                          {tInvoices('download')}
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </AppCard>
          </TabsContent>

          <TabsContent value="inspections" className="mt-4">
            <AppCard
              icon={ClipboardCheck}
              title={t('inspectionsTitle')}
              badge={v.inspections.length || undefined}
              contentClassName="p-0"
            >
              {v.inspections.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {t('noInspections')}
                </p>
              ) : (
                <div className="divide-y">
                  {v.inspections.map((insp) => {
                    const conditions = insp.items.reduce(
                      (acc, item) => {
                        acc[item.condition] = (acc[item.condition] || 0) + 1
                        return acc
                      },
                      {} as Record<string, number>
                    )

                    return (
                      <div
                        key={insp.id}
                        className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{insp.template.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatPortalDate(insp.createdAt)}
                            {insp.completedAt &&
                              ` - ${t('completed', { date: formatPortalDate(insp.completedAt) })}`}
                          </p>
                          <div className="mt-1 flex gap-2">
                            {conditions.good && (
                              <span className="text-xs text-success">
                                {t('good', { count: conditions.good })}
                              </span>
                            )}
                            {conditions.fair && (
                              <span className="text-xs text-warning">
                                {t('fair', { count: conditions.fair })}
                              </span>
                            )}
                            {conditions.poor && (
                              <span className="text-xs text-destructive-text">
                                {t('poor', { count: conditions.poor })}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline">{insp.status}</Badge>
                          {insp.publicToken && (
                            <Link
                              href={`/share/inspection/${orgId}/${insp.publicToken}`}
                              className="text-xs text-brand-text hover:underline"
                            >
                              {t('view')}
                            </Link>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </AppCard>
          </TabsContent>

          {look.showTires && tires.length > 0 && (
            <TabsContent value="tires" className="mt-4">
              <AppCard icon={CircleDot} title="Stored Tyres (Tyre Hotel)" badge={tires.length}>
                <div className="divide-y divide-border/60">
                  {tires.map((set) => (
                    <div key={set.id} className="py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-semibold text-base">
                              {[set.brand, set.model].filter(Boolean).join(' ') || 'Tyre Set'}
                            </h4>
                            <Badge variant="outline" className="capitalize">
                              {set.season} tyres
                            </Badge>
                            {set.withRims && <Badge variant="secondary">On Rims</Badge>}
                          </div>
                          <p className="text-sm text-muted-foreground mt-0.5">
                            {set.size} · {set.quantity} tyres
                            {set.studded ? ' · Studded' : ''}
                          </p>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          Stored since {formatPortalDate(set.storedSince)}
                        </span>
                      </div>

                      {set.measurements && set.measurements.length > 0 && (
                        <div className="mt-3 rounded-md bg-muted/40 p-2.5 text-xs">
                          <span className="font-medium text-foreground">Tread Depth (mm): </span>
                          <span className="text-muted-foreground tabular-nums">
                            {set.measurements
                              .map((m) =>
                                m.treadDepthMm != null
                                  ? `${m.position ? `${m.position}: ` : ''}${m.treadDepthMm} mm`
                                  : null
                              )
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </AppCard>
            </TabsContent>
          )}
        </Tabs>
      </div>
    </PortalShell>
  )
}
