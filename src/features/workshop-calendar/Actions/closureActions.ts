'use server'

import { revalidatePath } from 'next/cache'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { closureInputSchema } from '../Schema/calendarSchema'

const MANAGE = [{ action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS }]

function revalidate() {
  revalidatePath('/settings/opening-hours')
  revalidatePath('/workboard')
  revalidatePath('/book')
}

export interface ClosureView {
  id: string
  name: string
  startDate: string
  endDate: string
  startTime: string | null
  endTime: string | null
  repeatsYearly: boolean
}

export async function listClosures() {
  return withAuth(
    async ({ organizationId }): Promise<ClosureView[]> =>
      withTenant(organizationId, async (tx) => {
        const rows = await tx.workshopClosure.findMany({
          where: { organizationId },
          orderBy: { startDate: 'asc' },
        })

        return rows.map((r) => ({
          id: r.id,
          name: r.name,
          startDate: r.startDate.toISOString().slice(0, 10),
          endDate: r.endDate.toISOString().slice(0, 10),
          startTime: r.startTime,
          endTime: r.endTime,
          repeatsYearly: r.repeatsYearly,
        }))
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

export async function createClosure(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = closureInputSchema.parse(input)

      return withTenant(organizationId, async (tx) => {
        const created = await tx.workshopClosure.create({
          data: {
            organizationId,
            name: data.name,
            startDate: new Date(`${data.startDate}T00:00:00.000Z`),
            endDate: new Date(`${data.endDate}T00:00:00.000Z`),
            startTime: data.startTime || null,
            endTime: data.endTime || null,
            repeatsYearly: Boolean(data.repeatsYearly),
          },
        })

        revalidate()
        return {
          id: created.id,
          name: created.name,
          startDate: data.startDate,
          endDate: data.endDate,
          startTime: created.startTime,
          endTime: created.endTime,
          repeatsYearly: created.repeatsYearly,
        }
      })
    },
    {
      requiredPermissions: MANAGE,
      audit: ({ result }) => ({
        action: 'settings.closure.create',
        entity: 'WorkshopClosure',
        entityId: result.id,
        message: `Added workshop closure "${result.name}" (${result.startDate} to ${result.endDate})`,
      }),
    }
  )
}

export async function updateClosure(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = closureInputSchema.parse(input)
      if (!data.id) throw new Error('Closure ID is required')

      return withTenant(organizationId, async (tx) => {
        const existing = await tx.workshopClosure.findFirst({
          where: { id: data.id, organizationId },
        })
        if (!existing) throw new Error('Closure not found')

        const updated = await tx.workshopClosure.update({
          where: { id: existing.id },
          data: {
            name: data.name,
            startDate: new Date(`${data.startDate}T00:00:00.000Z`),
            endDate: new Date(`${data.endDate}T00:00:00.000Z`),
            startTime: data.startTime || null,
            endTime: data.endTime || null,
            repeatsYearly: Boolean(data.repeatsYearly),
          },
        })

        revalidate()
        return {
          id: updated.id,
          name: updated.name,
          startDate: data.startDate,
          endDate: data.endDate,
          startTime: updated.startTime,
          endTime: updated.endTime,
          repeatsYearly: updated.repeatsYearly,
        }
      })
    },
    {
      requiredPermissions: MANAGE,
      audit: ({ result }) => ({
        action: 'settings.closure.update',
        entity: 'WorkshopClosure',
        entityId: result.id,
        message: `Updated workshop closure "${result.name}"`,
      }),
    }
  )
}

export async function deleteClosure(id: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const existing = await tx.workshopClosure.findFirst({
          where: { id, organizationId },
        })
        if (!existing) throw new Error('Closure not found')

        await tx.workshopClosure.delete({ where: { id: existing.id } })

        revalidate()
        return { id: existing.id, name: existing.name }
      }),
    {
      requiredPermissions: MANAGE,
      audit: ({ result }) => ({
        action: 'settings.closure.delete',
        entity: 'WorkshopClosure',
        entityId: result.id,
        message: `Removed workshop closure "${result.name}"`,
      }),
    }
  )
}
