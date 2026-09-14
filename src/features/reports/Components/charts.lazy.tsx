'use client'

import dynamic from 'next/dynamic'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * The report charts, loaded when first rendered.
 *
 * reports-client.tsx imported all nine chart modules statically, which put
 * recharts and every chart into the chunk the page cannot paint without --
 * for a page whose first tab shows one or two of them and whose CSV exports
 * need none. Each entry here becomes its own chunk; recharts itself lands in
 * one shared chunk that downloads once, after the page is already usable.
 *
 * Server rendering is left on so the first paint still carries the chart
 * markup; only the client code is deferred.
 */
const loading = () => <Skeleton className="h-[300px] w-full rounded-lg" />

export const RevenueBarChart = dynamic(
  () => import('./RevenueCharts').then((m) => m.RevenueBarChart),
  { loading }
)
export const RevenueTypeDonut = dynamic(
  () => import('./RevenueCharts').then((m) => m.RevenueTypeDonut),
  { loading }
)
export const ServiceStatusChart = dynamic(
  () => import('./ServiceCharts').then((m) => m.ServiceStatusChart),
  { loading }
)
export const ServiceTypeDonut = dynamic(
  () => import('./ServiceCharts').then((m) => m.ServiceTypeDonut),
  { loading }
)
export const TopCustomersChart = dynamic(
  () => import('./CustomerCharts').then((m) => m.TopCustomersChart),
  { loading }
)
export const TechnicianBarChart = dynamic(
  () => import('./TechnicianCharts').then((m) => m.TechnicianBarChart),
  { loading }
)
export const PartsDonut = dynamic(() => import('./PartsCharts').then((m) => m.PartsDonut), {
  loading,
})
export const DayOfWeekChart = dynamic(
  () => import('./JobAnalyticsCharts').then((m) => m.DayOfWeekChart),
  { loading }
)
export const ServiceTypeAnalyticsDonut = dynamic(
  () => import('./JobAnalyticsCharts').then((m) => m.ServiceTypeAnalyticsDonut),
  { loading }
)
export const MonthlyTrendChart = dynamic(
  () => import('./JobAnalyticsCharts').then((m) => m.MonthlyTrendChart),
  { loading }
)
export const RetentionBarChart = dynamic(
  () => import('./RetentionCharts').then((m) => m.RetentionBarChart),
  { loading }
)
export const TaxBarChart = dynamic(() => import('./TaxCharts').then((m) => m.TaxBarChart), {
  loading,
})
export const VehicleCostBarChart = dynamic(
  () => import('./VehicleCharts').then((m) => m.VehicleCostBarChart),
  { loading }
)
