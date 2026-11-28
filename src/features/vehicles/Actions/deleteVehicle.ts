'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { revalidatePath } from 'next/cache'

export async function deleteVehicle(vehicleId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const result = await tx.vehicle.deleteMany({
          where: { id: vehicleId, organizationId },
        })
        if (result.count === 0) throw new Error('Vehicle not found')

        revalidatePath('/')
        revalidatePath('/vehicles')

        return { success: true as const, vehicleId }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.DELETE, subject: PermissionSubject.VEHICLES },
      ],
      // Deleting a vehicle takes its service history with it. Creating and
      // updating one are both audited; this was not.
      audit: ({ result }) => ({
        action: 'vehicle.delete',
        entity: 'Vehicle',
        entityId: result.vehicleId,
        details: { key: 'vehicle_delete', params: { id: result.vehicleId } },
        metadata: { vehicleId: result.vehicleId },
      }),
    }
  )
}
