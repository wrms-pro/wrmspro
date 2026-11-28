'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { revalidatePath } from 'next/cache'
import { logAudit } from '@/lib/audit'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { calculateDueDate, isWithinAdvanceWindow } from '../Lib/reminderEngine'
import { randomBytes } from 'crypto'

/**
 * Lists all inspection reminder campaigns for the tenant.
 */
export async function listInspectionCampaigns() {
  return withAuth(async ({ organizationId }) => {
    return withTenant(organizationId, async (tx) => {
      return tx.inspectionReminderCampaign.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { sends: true } },
        },
      })
    })
  })
}

/**
 * Creates a new inspection reminder campaign.
 */
export async function createInspectionCampaign(data: {
  name: string
  intervalMonths?: number
  advanceDays?: number
  channels?: string[]
  template?: string
}) {
  return withAuth(
    async ({ organizationId, userId }) => {
      return withTenant(organizationId, async (tx) => {
        const campaign = await tx.inspectionReminderCampaign.create({
          data: {
            organizationId,
            name: data.name,
            intervalMonths: data.intervalMonths ?? 12,
            advanceDays: data.advanceDays ?? 14,
            channels: data.channels ?? ['sms', 'email'],
            template:
              data.template ||
              'Hi {customerName}, your {vehicleName} ({rego}) is due for its vehicle safety inspection on {dueDate}. Book online: {bookingUrl} - {workshopName}',
            isActive: true,
          },
        })

        await logAudit(
          { userId, organizationId },
          {
            action: 'inspection_reminder.campaign.create',
            message: `Created inspection reminder campaign ${campaign.name}`,
            metadata: { campaignId: campaign.id, name: campaign.name },
          }
        )

        revalidatePath('/settings/reminders')
        return campaign
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
    }
  )
}

/**
 * Dispatches due inspection reminders for a campaign.
 */
export async function dispatchCampaignReminders(campaignId: string) {
  return withAuth(async ({ organizationId, userId }) => {
    return withTenant(organizationId, async (tx) => {
      const campaign = await tx.inspectionReminderCampaign.findFirst({
        where: { id: campaignId, organizationId },
      })

      if (!campaign || !campaign.isActive) {
        throw new Error('Active campaign not found.')
      }

      const workshop = await tx.organization.findUnique({
        where: { id: organizationId },
        select: { name: true, portalSlug: true },
      })

      // Fetch vehicles with their latest inspections and customer details
      const vehicles = await tx.vehicle.findMany({
        where: { organizationId, isArchived: false },
        include: {
          customer: true,
          inspections: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { createdAt: true },
          },
        },
      })

      const now = new Date()
      let dispatchedCount = 0

      for (const v of vehicles) {
        if (!v.customer) continue

        const lastInspectionDate = v.inspections[0]?.createdAt ?? v.createdAt
        const dueDate = calculateDueDate(lastInspectionDate, campaign.intervalMonths)

        if (isWithinAdvanceWindow(dueDate, campaign.advanceDays, now)) {
          // Check if already sent in the last 30 days
          const recentSend = await tx.inspectionReminderSend.findFirst({
            where: {
              organizationId,
              campaignId: campaign.id,
              vehicleId: v.id,
              sentAt: { gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) },
            },
          })

          if (recentSend) continue

          const token = randomBytes(16).toString('hex')
          const bookingUrl = `https://app.wrmspro.com.au/b/${token}`
          const recipient = v.customer.phone || v.customer.email || 'N/A'

          await tx.inspectionReminderSend.create({
            data: {
              organizationId,
              campaignId: campaign.id,
              vehicleId: v.id,
              customerId: v.customer.id,
              channel: v.customer.phone ? 'sms' : 'email',
              recipient,
              status: 'sent',
              token,
            },
          })

          dispatchedCount++
        }
      }

      await logAudit(
        { userId, organizationId },
        {
          action: 'inspection_reminder.campaign.dispatch',
          message: `Dispatched ${dispatchedCount} reminders for campaign ${campaignId}`,
          metadata: { campaignId, dispatchedCount },
        }
      )

      revalidatePath('/settings/reminders')
      return { success: true, dispatchedCount }
    })
  })
}
