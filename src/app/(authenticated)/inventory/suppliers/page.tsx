import { getSuppliers } from '@/features/inventory/Actions/supplierActions'
import { PageHeader } from '@/components/page-header'
import { SuppliersClient } from './suppliers-client'
import { getTranslations } from 'next-intl/server'

/**
 * Supplier list.
 *
 * `supplierActions` has existed with no page to reach it from — every mutation
 * in it calls `revalidatePath('/inventory/suppliers')` for a route that did not
 * exist, so the revalidation was a no-op and the feature was unreachable.
 */
export default async function SuppliersPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; page?: string; archived?: string }>
}) {
  const params = await searchParams
  const t = await getTranslations('inventory.suppliers')

  const result = await getSuppliers({
    search: params.search,
    includeArchived: params.archived === '1',
    page: params.page ? Number.parseInt(params.page, 10) : 1,
  })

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

  return (
    <>
      <PageHeader />
      <div className="flex flex-1 flex-col gap-4 p-4 pt-0">
        <SuppliersClient
          suppliers={result.data.suppliers.map((s) => ({
            id: s.id,
            name: s.name,
            contactName: s.contactName,
            phone: s.phone,
            email: s.email,
            website: s.website,
            address: s.address,
            notes: s.notes,
            isArchived: s.isArchived,
            partCount: s._count.inventoryParts,
            orderCount: s._count.purchaseOrders,
          }))}
          total={result.data.total}
          page={result.data.page}
          pageSize={result.data.pageSize}
          search={params.search ?? ''}
          includeArchived={params.archived === '1'}
        />
      </div>
    </>
  )
}
