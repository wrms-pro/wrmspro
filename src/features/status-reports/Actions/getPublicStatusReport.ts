'use server'

import { withTenant } from '@/lib/tenant-db'

/**
 * Nothing in the tree calls this today: the share page under
 * `app/(public)/share/status-report/[orgId]/[token]` reads the report itself.
 * It is scoped anyway rather than left as an unscoped token lookup, so wiring
 * it up later cannot reintroduce one. Worth deleting outright — left in place
 * because that is a call for whoever owns this feature, not for a tenancy pass.
 */
export async function getPublicStatusReport(organizationId: string, token: string) {
  const report = await withTenant(organizationId, (tx) =>
    tx.statusReport.findFirst({
      where: { publicToken: token, organizationId },
      include: {
        serviceRecord: {
          select: {
            title: true,
            description: true,
            status: true,
            vehicle: {
              select: {
                make: true,
                model: true,
                year: true,
                licensePlate: true,
                customer: {
                  select: { name: true },
                },
              },
            },
          },
        },
        technician: {
          select: { name: true },
        },
        organization: {
          select: { name: true },
        },
      },
    })
  )

  if (!report) throw new Error('Status report not found')

  if (report.expiresAt && report.expiresAt < new Date()) {
    throw new Error('This status report has expired')
  }

  // Update viewedAt on first view
  if (!report.viewedAt) {
    await withTenant(organizationId, (tx) =>
      tx.statusReport.update({
        where: { id: report.id },
        data: { viewedAt: new Date() },
      })
    )
  }

  return {
    id: report.id,
    title: report.title,
    message: report.message,
    videoUrl: report.videoUrl,
    videoFileName: report.videoFileName,
    status: report.status,
    createdAt: report.createdAt,
    expiresAt: report.expiresAt,
    customerFeedback: report.customerFeedback,
    feedbackAt: report.feedbackAt,
    serviceRecord: {
      title: report.serviceRecord.title,
      description: report.serviceRecord.description,
      status: report.serviceRecord.status,
    },
    vehicle: report.serviceRecord.vehicle
      ? {
          make: report.serviceRecord.vehicle.make,
          model: report.serviceRecord.vehicle.model,
          year: report.serviceRecord.vehicle.year,
          licensePlate: report.serviceRecord.vehicle.licensePlate,
        }
      : null,
    technician: report.technician ? { name: report.technician.name } : null,
    organization: { name: report.organization.name },
  }
}
