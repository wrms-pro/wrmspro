'use server'

import { withTenant } from '@/lib/tenant-db'
import { notify } from '@/lib/notify'
import { submitFeedbackSchema } from '../Schema/statusReportSchema'

export async function submitStatusReportFeedback(input: unknown) {
  const data = submitFeedbackSchema.parse(input)

  // One transaction, scoped to the workshop the share link names. The
  // already-submitted check and the write that satisfies it belong together:
  // two submissions arriving at once both passed the check before.
  const report = await withTenant(data.organizationId, async (tx) => {
    const found = await tx.statusReport.findUnique({
      where: { publicToken: data.token },
      include: {
        serviceRecord: {
          select: {
            id: true,
            title: true,
            vehicleId: true,
            customer: { select: { name: true } },
            vehicle: {
              select: {
                year: true,
                make: true,
                model: true,
                customer: { select: { name: true } },
              },
            },
          },
        },
      },
    })

    if (!found) throw new Error('Status report not found')
    if (found.organizationId !== data.organizationId) throw new Error('Status report not found')
    if (found.expiresAt && found.expiresAt < new Date())
      throw new Error('This status report has expired')
    if (found.customerFeedback) throw new Error('Feedback has already been submitted')

    await tx.statusReport.update({
      where: { id: found.id },
      data: {
        customerFeedback: data.feedback.slice(0, 2000),
        feedbackAt: new Date(),
      },
    })

    return found
  })

  // Notify the organization about the feedback
  const vehicle = report.serviceRecord.vehicle
  const vehicleName = vehicle
    ? [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ')
    : report.serviceRecord.title
  const customerName = (report.serviceRecord.customer ?? vehicle?.customer)?.name ?? 'Customer'

  await notify({
    organizationId: report.organizationId,
    type: 'status_report_feedback',
    title: 'New Status Report Feedback',
    message: `${customerName} responded to the status report for ${vehicleName}: "${data.feedback.length > 100 ? data.feedback.slice(0, 100) + '...' : data.feedback}"`,
    entityType: 'ServiceRecord',
    entityId: report.serviceRecord.id,
    entityUrl: report.serviceRecord.vehicleId
      ? `/vehicles/${report.serviceRecord.vehicleId}/service/${report.serviceRecord.id}?tab=statusReports`
      : `/sales/${report.serviceRecord.id}?tab=statusReports`,
  })

  return { success: true }
}
