import { notFound } from 'next/navigation'
import { getPurchaseOrder } from '@/features/inventory/Actions/purchaseOrderActions'
import { getSettings } from '@/features/settings/Actions/settingsActions'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { PageHeader } from '@/components/page-header'
import { PurchaseOrderDetailClient } from './purchase-order-detail-client'

export default async function PurchaseOrderPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const [result, settingsResult] = await Promise.all([
    getPurchaseOrder(id),
    getSettings([SETTING_KEYS.CURRENCY_CODE]),
  ])

  if (!result.success || !result.data) notFound()

  const po = result.data
  const settings = settingsResult.success && settingsResult.data ? settingsResult.data : {}

  return (
    <>
      <PageHeader />
      <div className="flex flex-1 flex-col gap-4 p-4 pt-0">
        <PurchaseOrderDetailClient
          order={{
            id: po.id,
            poNumber: po.poNumber,
            status: po.status,
            notes: po.notes,
            supplierName: po.supplier.name,
            supplierEmail: po.supplier.email,
            supplierPhone: po.supplier.phone,
            orderedAt: po.orderedAt ? po.orderedAt.toISOString() : null,
            expectedAt: po.expectedAt ? po.expectedAt.toISOString() : null,
            receivedAt: po.receivedAt ? po.receivedAt.toISOString() : null,
            // Decimal columns cross as strings. Turning them into doubles here
            // would undo the whole point of storing them as DECIMAL(19,4).
            subtotal: po.subtotal.toString(),
            totalAmount: po.totalAmount.toString(),
            lines: po.lines.map((l) => ({
              id: l.id,
              description: l.description,
              quantity: l.quantity.toString(),
              unitCost: l.unitCost.toString(),
              lineTotal: l.lineTotal.toString(),
              receivedQty: l.receivedQty.toString(),
              partName: l.inventoryPart?.name ?? null,
            })),
          }}
          currencyCode={settings[SETTING_KEYS.CURRENCY_CODE] || 'AUD'}
        />
      </div>
    </>
  )
}
