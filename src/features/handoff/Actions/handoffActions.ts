'use server'

import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { logAudit } from '@/lib/audit'

export interface HandoffContext {
  valid: boolean
  organizationId?: string
  entityType?: 'serviceRecord' | 'inspection'
  entityId?: string
  title?: string
  vehicleName?: string
  rego?: string
}

/**
 * Validates a public mobile handoff token without requiring customer login.
 */
export async function validateHandoffToken(token: string): Promise<HandoffContext> {
  // Check ServiceRecord public token
  const record = await db.serviceRecord.findFirst({
    where: { publicToken: token },
    include: {
      vehicle: true,
      organization: { select: { id: true, name: true } },
    },
  })

  if (record) {
    return {
      valid: true,
      organizationId: record.organizationId,
      entityType: 'serviceRecord',
      entityId: record.id,
      title: record.title,
      vehicleName: record.vehicle ? `${record.vehicle.make} ${record.vehicle.model}` : undefined,
      rego: record.vehicle?.licensePlate || undefined,
    }
  }

  // Check inspection reminder send token
  const reminderSend = await db.inspectionReminderSend.findFirst({
    where: { token },
    include: {
      vehicle: true,
    },
  })

  if (reminderSend) {
    return {
      valid: true,
      organizationId: reminderSend.organizationId,
      entityType: 'inspection',
      entityId: reminderSend.vehicleId || undefined,
      title: 'Vehicle Safety Check Photos',
      vehicleName: reminderSend.vehicle ? `${reminderSend.vehicle.make} ${reminderSend.vehicle.model}` : undefined,
      rego: reminderSend.vehicle?.licensePlate || undefined,
    }
  }

  return { valid: false }
}

/**
 * Uploads a photo from mobile handoff to the targeted entity.
 */
export async function submitHandoffUpload(
  token: string,
  imageUrl: string,
  caption?: string
) {
  const context = await validateHandoffToken(token)
  if (!context.valid || !context.organizationId || !context.entityId) {
    throw new Error('Invalid or expired mobile handoff session.')
  }

  const organizationId = context.organizationId
  const entityId = context.entityId
  const entityType = context.entityType || 'serviceRecord'

  return withTenant(organizationId, async (tx) => {
    if (entityType === 'serviceRecord') {
      await tx.serviceAttachment.create({
        data: {
          serviceRecordId: entityId,
          fileUrl: imageUrl,
          fileName: caption || 'Mobile Handoff Photo',
          fileSize: 1024,
          fileType: 'image/jpeg',
        },
      })
    }

    await logAudit(
      { userId: 'system', organizationId },
      {
        action: 'handoff.upload',
        message: `Uploaded mobile handoff photo for ${entityType} ${entityId}`,
        metadata: { entityType, entityId, caption },
      }
    )

    return { success: true }
  })
}
