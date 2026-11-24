'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { revalidatePath } from 'next/cache'

export async function unarchiveVehicle(vehicleId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const result = await tx.vehicle.updateMany({
          where: { id: vehicleId, organizationId },
          data: { isArchived: false, archiveReason: null },
        })
        if (result.count === 0) throw new Error('Vehicle not found')

        revalidatePath('/')
        revalidatePath('/vehicles')
        revalidatePath(`/vehicles/${vehicleId}`)

        return { success: true as const, vehicleId }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.VEHICLES },
      ],
      audit: ({ result }) => ({
        action: 'vehicle.unarchive',
        entity: 'Vehicle',
        entityId: result.vehicleId,
        details: { key: 'vehicle_unarchive', params: { id: result.vehicleId } },
        metadata: { vehicleId: result.vehicleId },
      }),
    }
  )
}
