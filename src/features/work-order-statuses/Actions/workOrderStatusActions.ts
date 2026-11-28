'use server'

import { revalidatePath } from 'next/cache'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { isStage, type WorkOrderStatusOption } from '../Lib/stages'
import {
  reorderWorkOrderStatusesSchema,
  updateWorkOrderStatusSchema,
  workOrderStatusSchema,
} from '../Schema/workOrderStatusSchema'

/** Cap per stage to prevent runaway lists and maintain clean UI hierarchy */
const MAX_PER_STAGE = 12

const SELECT = {
  id: true,
  name: true,
  stage: true,
  color: true,
  notifyCustomer: true,
  messageTemplate: true,
  sortOrder: true,
} as const

const MANAGE = [{ action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS }]

function revalidate() {
  revalidatePath('/settings/work-order-statuses')
  revalidatePath('/work-orders')
  revalidatePath('/workboard')
}

/**
 * List active custom statuses for an organization.
 * Scoped to organizationId under RLS.
 */
export async function listWorkOrderStatuses() {
  return withAuth(
    async ({ organizationId }): Promise<WorkOrderStatusOption[]> =>
      withTenant(organizationId, async (tx) => {
        const rows = await tx.workOrderStatus.findMany({
          where: { organizationId, archivedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: SELECT,
        })

        return rows
          .filter((row) => isStage(row.stage))
          .map((row) => ({ ...row, stage: row.stage as WorkOrderStatusOption['stage'] }))
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SERVICES }],
    }
  )
}

/**
 * Creates a custom work order status under one of the 3 stages.
 */
export async function createWorkOrderStatus(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = workOrderStatusSchema.parse(input)

      return withTenant(organizationId, async (tx) => {
        const inStage = await tx.workOrderStatus.count({
          where: { organizationId, stage: data.stage, archivedAt: null },
        })
        if (inStage >= MAX_PER_STAGE) {
          throw new Error('That stage has reached the maximum number of allowed statuses (12)')
        }

        const created = await tx.workOrderStatus.create({
          data: {
            organizationId,
            name: data.name,
            stage: data.stage,
            color: data.color,
            notifyCustomer: data.notifyCustomer,
            messageTemplate: data.messageTemplate || null,
            sortOrder: inStage,
          },
          select: SELECT,
        })

        revalidate()
        return created
      })
    },
    {
      requiredPermissions: MANAGE,
      audit: ({ result }) => ({
        action: 'settings.workOrderStatus.create',
        entity: 'WorkOrderStatus',
        entityId: result.id,
        message: `Created work order status "${result.name}" in stage "${result.stage}"`,
        metadata: { stage: result.stage },
      }),
    }
  )
}

/**
 * Updates a custom status name, color, stage, or notification preferences.
 * If stage changes, clears customStatusId on records in the old stage.
 */
export async function updateWorkOrderStatus(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = updateWorkOrderStatusSchema.parse(input)

      return withTenant(organizationId, async (tx) => {
        const existing = await tx.workOrderStatus.findFirst({
          where: { id: data.id, organizationId, archivedAt: null },
          select: { id: true, stage: true },
        })
        if (!existing) {
          throw new Error('Status not found')
        }

        if (existing.stage !== data.stage) {
          await tx.serviceRecord.updateMany({
            where: { organizationId, customStatusId: existing.id },
            data: { customStatusId: null, customStatusSince: null },
          })
        }

        const updated = await tx.workOrderStatus.update({
          where: { id: existing.id },
          data: {
            name: data.name,
            stage: data.stage,
            color: data.color,
            notifyCustomer: data.notifyCustomer,
            messageTemplate: data.messageTemplate || null,
          },
          select: SELECT,
        })

        revalidate()
        return updated
      })
    },
    {
      requiredPermissions: MANAGE,
      audit: ({ result }) => ({
        action: 'settings.workOrderStatus.update',
        entity: 'WorkOrderStatus',
        entityId: result.id,
        message: `Updated work order status "${result.name}"`,
        metadata: { stage: result.stage },
      }),
    }
  )
}

/**
 * Soft archives a custom status so historical records preserve their status badge.
 */
export async function archiveWorkOrderStatus(id: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const existing = await tx.workOrderStatus.findFirst({
          where: { id, organizationId, archivedAt: null },
          select: { id: true, name: true },
        })
        if (!existing) {
          throw new Error('Status not found')
        }

        await tx.workOrderStatus.update({
          where: { id: existing.id },
          data: { archivedAt: new Date() },
        })

        revalidate()
        return existing
      }),
    {
      requiredPermissions: MANAGE,
      audit: ({ result }) => ({
        action: 'settings.workOrderStatus.archive',
        entity: 'WorkOrderStatus',
        entityId: result.id,
        message: `Archived work order status "${result.name}"`,
      }),
    }
  )
}

/**
 * Reorders custom statuses within a stage.
 */
export async function reorderWorkOrderStatuses(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = reorderWorkOrderStatusesSchema.parse(input)

      return withTenant(organizationId, async (tx) => {
        const rows = await tx.workOrderStatus.findMany({
          where: { organizationId, stage: data.stage, archivedAt: null },
          select: { id: true },
        })
        const known = new Set(rows.map((row) => row.id))
        const ordered = data.ids.filter((id) => known.has(id))

        for (let i = 0; i < ordered.length; i++) {
          await tx.workOrderStatus.update({
            where: { id: ordered[i] },
            data: { sortOrder: i },
          })
        }

        revalidate()
        return { stage: data.stage, count: ordered.length }
      })
    },
    { requiredPermissions: MANAGE }
  )
}
