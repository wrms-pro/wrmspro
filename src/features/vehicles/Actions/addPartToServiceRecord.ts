'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { revalidatePath } from 'next/cache'
import { onInventoryChanged } from '@/features/inventory/Lib/onInventoryChanged'
import { reconcileInventoryForParts } from '@/features/inventory/Lib/reconcileStock'
import { retotalServiceRecord } from '@/features/vehicles/Lib/retotalServiceRecord'

export async function addPartToServiceRecord(input: {
  serviceRecordId: string
  partNumber?: string
  name: string
  quantity: number
  unit?: string | null
  unitPrice: number
  total: number
  unitCost: number
  inventoryPartId?: string
}) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const record = await tx.serviceRecord.findFirst({
          where: { id: input.serviceRecordId, organizationId },
          select: {
            id: true,
            vehicleId: true,
            subtotal: true,
            taxRate: true,
            taxInclusive: true,
            discountType: true,
            discountValue: true,
            title: true,
            invoiceNumber: true,
          },
        })
        if (!record) throw new Error('Service record not found')

        // Create the part, recalculate totals and deduct inventory stock in one
        // transaction so the line and its stock movement commit together.
        const part = await withTenant(organizationId, async (tx) => {
          const created = await tx.servicePart.create({
            data: {
              partNumber: input.partNumber || null,
              name: input.name,
              quantity: input.quantity,
              unit: input.unit || null,
              unitPrice: input.unitPrice,
              total: input.total,
              unitCost: input.unitCost,
              inventoryPartId: input.inventoryPartId || null,
              serviceRecordId: record.id,
            },
          })

          // Recalculate totals. This was a verbatim copy of retotalServiceRecord;
          // calling it instead keeps one definition of how a record totals, and
          // picks up exact arithmetic and the discountAmount write for free.
          await retotalServiceRecord(record.id, organizationId, tx)

          // Deduct inventory stock for the newly added line (delta from empty).
          await reconcileInventoryForParts(
            tx,
            organizationId,
            [],
            [{ inventoryPartId: input.inventoryPartId, quantity: input.quantity }],
            {
              reason: 'service_record',
              userId,
              serviceRecordId: record.id,
              serviceRecordLabel: record.invoiceNumber || record.title,
            }
          )

          return created
        })

        revalidatePath(
          record.vehicleId
            ? `/vehicles/${record.vehicleId}/service/${record.id}`
            : `/sales/${record.id}`
        )
        if (input.inventoryPartId) await onInventoryChanged(organizationId)

        return part
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
    }
  )
}
