'use server'

import { db } from '@/lib/db'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { revalidatePath } from 'next/cache'
import { notificationBus } from '@/lib/notification-bus'
import { createTechnicianSchema, updateTechnicianSchema } from '../Schema/workboardSchema'

export async function getTechnicians() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const technicians = await tx.technician.findMany({
          where: { organizationId, isActive: true },
          orderBy: { sortOrder: 'asc' },
          select: {
            id: true,
            name: true,
            color: true,
            isActive: true,
            sortOrder: true,
            dailyCapacity: true,
            userId: true,
            organizationId: true,
            createdAt: true,
            updatedAt: true,
          },
        })
        return technicians
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.WORK_BOARD },
      ],
    }
  )
}

export async function createTechnician(input: unknown) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const data = createTechnicianSchema.parse(input)

        // If userId provided, return existing technician instead of creating duplicate
        if (data.userId) {
          const existing = await tx.technician.findFirst({
            where: { userId: data.userId, organizationId },
          })
          if (existing) return existing
        }

        // The technician list renders the linked user's name and email
        // (see getTechnicians), so an arbitrary userId here shows one account's
        // details inside another organisation. Membership is the check that
        // makes the link meaningful.
        if (data.userId) {
          const member = await tx.organizationMember.findFirst({
            where: { userId: data.userId, organizationId },
            select: { id: true },
          })
          if (!member) throw new Error('User is not a member of this organization')
        }

        const maxOrder = await tx.technician.aggregate({
          where: { organizationId },
          _max: { sortOrder: true },
        })

        const technician = await tx.technician.create({
          data: {
            name: data.name,
            color: data.color,
            userId: data.userId || null,
            sortOrder: (maxOrder._max.sortOrder ?? -1) + 1,
            organizationId,
          },
        })

        notificationBus.emit('workboard', {
          type: 'technician_created',
          organizationId,
          technician,
        })

        revalidatePath('/work-board')
        return technician
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.WORK_BOARD },
      ],
      audit: ({ result }) => ({
        action: 'technician.create',
        entity: 'Technician',
        entityId: result.id,
        details: { key: 'technician_create', params: { name: result.name } },
        metadata: { technicianId: result.id, technicianName: result.name },
      }),
    }
  )
}

export async function updateTechnician(input: unknown) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const data = updateTechnicianSchema.parse(input)
        const { id, ...updates } = data

        // Prevent linking a user that's already linked to another technician
        if (updates.userId) {
          const existing = await tx.technician.findFirst({
            where: { userId: updates.userId, organizationId, id: { not: id } },
          })
          if (existing) {
            throw new Error(`This user is already linked to technician "${existing.name}"`)
          }
        }

        const technician = await tx.technician.updateMany({
          where: { id, organizationId },
          data: updates,
        })

        // Sync denormalized techName on related service records when name changes
        if (updates.name) {
          await tx.serviceRecord.updateMany({
            where: { technicianId: id },
            data: { techName: updates.name },
          })
        }

        notificationBus.emit('workboard', {
          type: 'technician_updated',
          organizationId,
          technicianId: id,
        })

        revalidatePath('/work-board')
        return { ...technician, technicianId: id }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.WORK_BOARD },
      ],
      audit: ({ result }) => ({
        action: 'technician.update',
        entity: 'Technician',
        entityId: result.technicianId,
        details: { key: 'technician_update', params: { id: result.technicianId } },
        metadata: { technicianId: result.technicianId },
      }),
    }
  )
}

export async function deleteTechnician(id: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        await tx.technician.deleteMany({
          where: { id, organizationId },
        })
        notificationBus.emit('workboard', {
          type: 'technician_removed',
          organizationId,
          technicianId: id,
        })

        revalidatePath('/work-board')
        return { success: true, technicianId: id }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.DELETE, subject: PermissionSubject.WORK_BOARD },
      ],
      audit: ({ result }) => ({
        action: 'technician.delete',
        entity: 'Technician',
        entityId: result.technicianId,
        details: { key: 'technician_delete', params: { id: result.technicianId } },
        metadata: { technicianId: result.technicianId },
      }),
    }
  )
}

export async function assignTechToUnassignedWorkOrders(technicianId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const technician = await tx.technician.findFirst({
          where: { id: technicianId, organizationId, isActive: true },
          select: { id: true, name: true },
        })

        if (!technician) throw new Error('Technician not found')

        const result = await tx.serviceRecord.updateMany({
          where: {
            organizationId,
            technicianId: null,
          },
          data: {
            technicianId: technician.id,
            techName: technician.name,
          },
        })

        revalidatePath('/work-board')
        return { updated: result.count }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
    }
  )
}

export async function getOrgMembers() {
  return withAuth(async ({ organizationId }) =>
    withTenant(organizationId, async (tx) => {
      const members = await tx.organizationMember.findMany({
        where: { organizationId },
        select: {
          userId: true,
          user: { select: { id: true, name: true, email: true } },
        },
      })
      return members.map((m) => ({
        id: m.user.id,
        name: m.user.name,
        email: m.user.email,
      }))
    })
  )
}
