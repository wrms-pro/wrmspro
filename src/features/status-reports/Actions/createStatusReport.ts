'use server'

import { toSafeDate } from '@/lib/invoice-utils'
import { randomBytes } from 'crypto'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { createStatusReportSchema } from '../Schema/statusReportSchema'

export async function createStatusReport(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const data = createStatusReportSchema.parse(input)

        // Verify the service record belongs to this org
        const serviceRecord = await tx.serviceRecord.findFirst({
          where: { id: data.serviceRecordId, organizationId },
          select: { id: true, technicianId: true },
        })
        if (!serviceRecord) throw new Error('Service record not found')

        // Find technician linked to current user
        const technician = await tx.technician.findFirst({
          where: { organizationId, userId, isActive: true },
          select: { id: true },
        })

        const report = await tx.statusReport.create({
          data: {
            publicToken: randomBytes(32).toString('hex'),
            title: data.title,
            message: data.message,
            videoUrl: data.videoUrl,
            videoFileName: data.videoFileName,
            serviceRecordId: data.serviceRecordId,
            organizationId,
            technicianId: technician?.id || serviceRecord.technicianId,
            // Published with or without a video: a written update is shareable too.
            status: 'published',
            expiresAt:
              toSafeDate(data.expiresAt) ?? new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
          },
        })

        return report
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) => ({
        action: 'statusReport.create',
        entity: 'StatusReport',
        entityId: result.id,
        details: {
          key: 'statusReport_create',
          params: { serviceRecordId: result.serviceRecordId },
        },
      }),
    }
  )
}
