'use server'

import { db } from '@/lib/db'
import { withCustomerSessionToken, withTenant } from '@/lib/tenant-db'
import { withAuth } from '@/lib/with-auth'
import { logAudit } from '@/lib/audit'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import crypto from 'node:crypto'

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
 * Creates an authorized mobile handoff session for a customer.
 * Persists in customer_sessions so it is accessible under PostgreSQL RLS via withCustomerSessionToken.
 */
export async function createHandoffSession(customerId: string) {
  return withAuth(
    async ({ userId, organizationId }) => {
      return withTenant(organizationId, async (tx) => {
        const token = crypto.randomBytes(32).toString('hex')
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000) // 24-hour expiration

        const session = await tx.customerSession.create({
          data: {
            token,
            customerId,
            organizationId,
            expiresAt,
          },
        })

        return {
          token: session.token,
          expiresAt: session.expiresAt,
        }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.WORK_ORDERS },
      ],
    }
  )
}

/**
 * Validates a mobile handoff token without requiring prior user login.
 * Supports service record publicToken, inspection reminder token, and customerSessionToken under RLS.
 */
export async function validateHandoffToken(token: string): Promise<HandoffContext> {
  if (!token || typeof token !== 'string') {
    return { valid: false }
  }

  // 1. Check ServiceRecord public token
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

  // 2. Check inspection reminder send token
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
      vehicleName: reminderSend.vehicle
        ? `${reminderSend.vehicle.make} ${reminderSend.vehicle.model}`
        : undefined,
      rego: reminderSend.vehicle?.licensePlate || undefined,
    }
  }

  // 3. Check customer session token under RLS
  return withCustomerSessionToken(token, async (tx) => {
    const session = await tx.customerSession.findFirst({
      where: {
        token,
        expiresAt: { gt: new Date() },
      },
      include: {
        customer: true,
      },
    })

    if (!session) {
      return { valid: false }
    }

    return withTenant(session.organizationId, async (tenantTx) => {
      const rec = await tenantTx.serviceRecord.findFirst({
        where: { customerId: session.customerId },
        orderBy: { createdAt: 'desc' },
        include: { vehicle: true },
      })

      if (rec) {
        return {
          valid: true,
          organizationId: session.organizationId,
          entityType: 'serviceRecord',
          entityId: rec.id,
          title: rec.title,
          vehicleName: rec.vehicle ? `${rec.vehicle.make} ${rec.vehicle.model}` : undefined,
          rego: rec.vehicle?.licensePlate || undefined,
        }
      }

      return {
        valid: true,
        organizationId: session.organizationId,
        entityType: 'inspection',
        entityId: session.customerId,
        title: 'Vehicle Safety Check Photos',
        vehicleName: 'Customer Vehicle',
      }
    })
  })
}

/**
 * Uploads a photo from mobile handoff to the targeted entity within tenant scope.
 */
export async function submitHandoffUpload(token: string, imageUrl: string, caption?: string) {
  const context = await validateHandoffToken(token)
  if (!context.valid || !context.organizationId || !context.entityId) {
    throw new Error('Invalid or expired mobile handoff session.')
  }

  const organizationId = context.organizationId
  const entityId = context.entityId
  const entityType = context.entityType || 'serviceRecord'

  return withCustomerSessionToken(token, async () => {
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
  })
}
