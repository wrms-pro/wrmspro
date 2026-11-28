'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { revalidatePath } from 'next/cache'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { z } from 'zod'

const updateAttachmentSchema = z.object({
  id: z.string(),
  description: z.string().optional(),
  includeInInvoice: z.boolean().optional(),
})

export async function updateServiceAttachment(input: unknown) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const data = updateAttachmentSchema.parse(input)

        const attachment = await tx.serviceAttachment.findFirst({
          where: {
            id: data.id,
            serviceRecord: { organizationId },
          },
          include: {
            serviceRecord: { select: { vehicleId: true, id: true } },
          },
        })
        if (!attachment) throw new Error('Attachment not found')

        const updated = await tx.serviceAttachment.update({
          where: { id: data.id },
          data: {
            ...(data.description !== undefined && {
              description: data.description,
            }),
            ...(data.includeInInvoice !== undefined && {
              includeInInvoice: data.includeInInvoice,
            }),
          },
        })

        const { vehicleId, id: serviceId } = attachment.serviceRecord
        revalidatePath(`/vehicles/${vehicleId}/service/${serviceId}`)

        return updated
      }),
    {
      requiredPermissions: [
        {
          action: PermissionAction.UPDATE,
          subject: PermissionSubject.SERVICES,
        },
      ],
    }
  )
}
