'use server'

import { toSafeDate } from '@/lib/invoice-utils'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { revalidatePath } from 'next/cache'
import { demoGuard } from '@/lib/demo'
import { nextRunAfter } from '@/lib/recurrence'
import {
  createReportScheduleSchema,
  updateReportScheduleSchema,
} from '../Schema/reportScheduleSchema'

export async function getReportSchedules() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const schedules = await tx.reportSchedule.findMany({
          where: { organizationId },
          orderBy: { createdAt: 'desc' },
        })

        return schedules.map((s) => ({
          ...s,
          sections: JSON.parse(s.sections) as string[],
          recipients: JSON.parse(s.recipients) as string[],
        }))
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.REPORTS }],
    }
  )
}

export async function getOrgMembers() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const members = await tx.organizationMember.findMany({
          where: { organizationId },
          select: {
            user: { select: { id: true, name: true, email: true } },
          },
        })
        return members.map((m) => m.user)
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.REPORTS }],
    }
  )
}

/**
 * Refuse recipients who are not in this workshop.
 *
 * The picker only offers members (see getOrgMembers), but the action is an
 * endpoint and the schema accepts any array of strings. Without this, a
 * schedule could be pointed at a user id from another organisation, and the
 * cron would email them this workshop's revenue, tax and past-due figures every
 * week. The cron scopes its own lookup too; this exists so the mistake is
 * refused when it is made rather than silently producing a schedule that sends
 * to fewer people than it lists.
 */
async function assertRecipientsAreMembers(
  organizationId: string,
  recipientIds: string[]
): Promise<void> {
  // Declares the tenant for itself; reentrant, so it joins the caller's
  // transaction when there is one.
  const members = await withTenant(organizationId, (tx) =>
    tx.organizationMember.findMany({
      where: { organizationId, userId: { in: recipientIds } },
      select: { userId: true },
    })
  )
  const known = new Set(members.map((m) => m.userId))
  const strangers = recipientIds.filter((id) => !known.has(id))
  if (strangers.length > 0) {
    throw new Error('Reports can only be sent to members of this workshop')
  }
}

export async function createReportSchedule(input: unknown) {
  return withAuth(
    async ({ organizationId, userId }) =>
      withTenant(organizationId, async (tx) => {
        const data = createReportScheduleSchema.parse(input)
        await assertRecipientsAreMembers(organizationId, data.recipients)
        const nextRunDate = nextRunAfter(new Date(), data.frequency)

        const schedule = await tx.reportSchedule.create({
          data: {
            name: data.name || 'Scheduled Report',
            frequency: data.frequency,
            dateRange: data.dateRange || 'last30d',
            sections: JSON.stringify(data.sections),
            recipients: JSON.stringify(data.recipients),
            nextRunDate,
            endDate: toSafeDate(data.endDate) ?? null,
            organizationId,
            createdById: userId,
          },
        })

        revalidatePath('/settings/report-schedule')
        return schedule
      }),
    {
      requiredPermissions: [
        {
          action: PermissionAction.CREATE,
          subject: PermissionSubject.REPORTS,
        },
      ],
    }
  )
}

export async function updateReportSchedule(input: unknown) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const data = updateReportScheduleSchema.parse(input)
        await assertRecipientsAreMembers(organizationId, data.recipients)

        const existing = await tx.reportSchedule.findFirst({
          where: { id: data.id, organizationId },
        })
        if (!existing) throw new Error('Schedule not found')

        const frequencyChanged = data.frequency !== existing.frequency
        const nextRunDate = frequencyChanged
          ? nextRunAfter(new Date(), data.frequency)
          : existing.nextRunDate

        const schedule = await tx.reportSchedule.update({
          where: { id: data.id },
          data: {
            name: data.name || 'Scheduled Report',
            frequency: data.frequency,
            dateRange: data.dateRange || 'last30d',
            sections: JSON.stringify(data.sections),
            recipients: JSON.stringify(data.recipients),
            nextRunDate,
            endDate: toSafeDate(data.endDate) ?? null,
            isActive: data.isActive ?? existing.isActive,
          },
        })

        revalidatePath('/settings/report-schedule')
        return schedule
      }),
    {
      requiredPermissions: [
        {
          action: PermissionAction.UPDATE,
          subject: PermissionSubject.REPORTS,
        },
      ],
    }
  )
}

export async function deleteReportSchedule(id: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const existing = await tx.reportSchedule.findFirst({
          where: { id, organizationId },
        })
        if (!existing) throw new Error('Schedule not found')

        await tx.reportSchedule.delete({ where: { id } })

        revalidatePath('/settings/report-schedule')
        return { deleted: true }
      }),
    {
      requiredPermissions: [
        {
          action: PermissionAction.DELETE,
          subject: PermissionSubject.REPORTS,
        },
      ],
    }
  )
}

export async function sendReportNow(id: string) {
  return withAuth(
    async ({ organizationId }) => {
      // Renders the report and emails it to the schedule's recipients, so it
      // is exactly what demo mode blocks. The coverage sweep missed it because
      // it reaches email through processOneSchedule rather than a named helper.
      demoGuard()

      // The transaction covers the ownership check and ends there. Rendering a
      // report and emailing it takes as long as it takes, and a transaction
      // held open across that is a connection nobody else can use.
      const schedule = await withTenant(organizationId, (tx) =>
        tx.reportSchedule.findFirst({ where: { id, organizationId } })
      )
      if (!schedule) throw new Error('Schedule not found')

      // Dynamically import and run the cron's processing logic for this single schedule
      const { processOneSchedule } = await import('@/lib/cron/report-schedules')
      await processOneSchedule(schedule)

      revalidatePath('/settings/report-schedule')
      return { sent: true }
    },
    {
      requiredPermissions: [
        {
          action: PermissionAction.UPDATE,
          subject: PermissionSubject.REPORTS,
        },
      ],
    }
  )
}

export async function toggleReportSchedule(id: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const existing = await tx.reportSchedule.findFirst({
          where: { id, organizationId },
        })
        if (!existing) throw new Error('Schedule not found')

        const isActive = !existing.isActive
        const nextRunDate = isActive
          ? nextRunAfter(new Date(), existing.frequency)
          : existing.nextRunDate

        const schedule = await tx.reportSchedule.update({
          where: { id },
          data: { isActive, nextRunDate },
        })

        revalidatePath('/settings/report-schedule')
        return schedule
      }),
    {
      requiredPermissions: [
        {
          action: PermissionAction.UPDATE,
          subject: PermissionSubject.REPORTS,
        },
      ],
    }
  )
}
