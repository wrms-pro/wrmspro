'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'

export async function getStatusReportsForService(serviceRecordId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        // A missing or foreign-org record yields an empty list rather than an
        // error: the reports query below is org-scoped anyway, and this action
        // runs during page renders of just-deleted records (see deleteServiceRecord
        // revalidating the current route).
        const serviceRecord = await tx.serviceRecord.findFirst({
          where: { id: serviceRecordId, organizationId },
          select: { id: true },
        })
        if (!serviceRecord) return []

        const reports = await tx.statusReport.findMany({
          where: { serviceRecordId, organizationId },
          select: {
            id: true,
            title: true,
            message: true,
            status: true,
            videoUrl: true,
            createdAt: true,
            publicToken: true,
            expiresAt: true,
            customerFeedback: true,
            feedbackAt: true,
            sentVia: true,
            sentAt: true,
          },
          orderBy: { createdAt: 'desc' },
        })

        return reports
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SERVICES }],
    }
  )
}
