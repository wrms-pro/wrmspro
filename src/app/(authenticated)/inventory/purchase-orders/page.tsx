import { getPurchaseOrders } from '@/features/inventory/Actions/purchaseOrderActions'
import { getSuppliers } from '@/features/inventory/Actions/supplierActions'
import { getSettings } from '@/features/settings/Actions/settingsActions'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { PageHeader } from '@/components/page-header'
import { PurchaseOrdersClient } from './purchase-orders-client'
import { getTranslations } from 'next-intl/server'

/**
 * Purchase order list.
 *
 * The actions behind this have existed since Phase 4 landed; the route they
 * revalidate did not, so nothing could reach them and the revalidation was a
 * no-op against a path with no page.
 */
export default async function PurchaseOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; supplierId?: string; page?: string }>
}) {
  const params = await searchParams
  const t = await getTranslations('inventory.purchaseOrders')

  const [result, suppliersResult, settingsResult] = await Promise.all([
    getPurchaseOrders({
      status: params.status,
      supplierId: params.supplierId,
      page: params.page ? Number.parseInt(params.page, 10) : 1,
    }),
    getSuppliers({}),
    getSettings([SETTING_KEYS.CURRENCY_CODE]),
  ])

  if (!result.success || !result.data) {
    return (
      <>
        <PageHeader />
        <div className="flex h-[50vh] items-center justify-center">
          <p className="text-muted-foreground">{result.error || t('loadFailed')}</p>
        </div>
      </>
    )
  }

  const settings = settingsResult.success && settingsResult.data ? settingsResult.data : {}

  return (
    <>
      <PageHeader />
      <div className="flex flex-1 flex-col gap-4 p-4 pt-0">
        <PurchaseOrdersClient
          orders={result.data.orders.map((o) => ({
            id: o.id,
            poNumber: o.poNumber,
            status: o.status,
            supplierName: o.supplier.name,
            supplierId: o.supplierId,
            expectedAt: o.expectedAt ? o.expectedAt.toISOString() : null,
            orderedAt: o.orderedAt ? o.orderedAt.toISOString() : null,
            // A string, not a number: the column is DECIMAL(19,4) and turning
            // it into a double on the way to the browser is exactly what the
            // Money work exists to stop.
            totalAmount: o.totalAmount.toString(),
            lineCount: o._count.lines,
          }))}
          total={result.data.total}
          page={result.data.page}
          pageSize={result.data.pageSize}
          status={params.status ?? ''}
          suppliers={
            suppliersResult.success && suppliersResult.data
              ? suppliersResult.data.suppliers.map((s) => ({ id: s.id, name: s.name }))
              : []
          }
          currencyCode={settings[SETTING_KEYS.CURRENCY_CODE] || 'USD'}
        />
      </div>
    </>
  )
}
