'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'

export async function getServiceRecordTechnician(serviceRecordId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const sr = await tx.serviceRecord.findFirst({
          where: { id: serviceRecordId, organizationId },
          select: {
            technicianId: true,
            technician: { select: { id: true, name: true } },
          },
        })
        if (!sr || !sr.technician) return null
        return { technician: sr.technician }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.WORK_BOARD },
      ],
    }
  )
}
