'use server'

import { revalidatePath } from 'next/cache'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { auditDetails } from '@/lib/audit'
import { createEquipmentSchema, updateEquipmentSchema } from '../Schema/equipmentSchema'

export async function listEquipment(params?: {
  status?: string
  search?: string
  take?: number
  skip?: number
}) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const search = params?.search?.trim()
        const status = params?.status && params.status !== 'all' ? params.status : undefined
        const take = params?.take ? Math.min(params.take, 100) : 50
        const skip = params?.skip ?? 0

        return tx.equipment.findMany({
          where: {
            organizationId,
            ...(status ? { status } : {}),
            ...(search
              ? {
                  OR: [
                    { name: { contains: search, mode: 'insensitive' } },
                    { serialNumber: { contains: search, mode: 'insensitive' } },
                    { modelNumber: { contains: search, mode: 'insensitive' } },
                    { manufacturer: { contains: search, mode: 'insensitive' } },
                  ],
                }
              : {}),
          },
          take,
          skip,
          orderBy: [{ status: 'asc' }, { serviceDueAt: 'asc' }, { name: 'asc' }],
        })
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SERVICES }],
    }
  )
}

export async function getEquipment(id: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const item = await tx.equipment.findFirst({
          where: { id, organizationId },
        })
        if (!item) throw new Error('Equipment not found')
        return item
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SERVICES }],
    }
  )
}

export async function createEquipment(rawInput: unknown) {
  const validated = createEquipmentSchema.parse(rawInput)

  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const item = await tx.equipment.create({
          data: {
            organizationId,
            name: validated.name,
            serialNumber: validated.serialNumber || null,
            modelNumber: validated.modelNumber || null,
            manufacturer: validated.manufacturer || null,
            status: validated.status,
            serviceDueAt: validated.serviceDueAt,
            lastServicedAt: validated.lastServicedAt,
            notes: validated.notes || null,
          },
        })

        revalidatePath('/equipment')
        return item
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) => ({
        action: 'equipment.create',
        entity: 'Equipment',
        entityId: result.id,
        details: auditDetails(result.name),
      }),
    }
  )
}

export async function updateEquipment(rawInput: unknown) {
  const validated = updateEquipmentSchema.parse(rawInput)

  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const existing = await tx.equipment.findFirst({
          where: { id: validated.id, organizationId },
          select: { id: true },
        })
        if (!existing) throw new Error('Equipment not found')

        const item = await tx.equipment.update({
          where: { id: validated.id },
          data: {
            ...(validated.name !== undefined ? { name: validated.name } : {}),
            ...(validated.serialNumber !== undefined
              ? { serialNumber: validated.serialNumber || null }
              : {}),
            ...(validated.modelNumber !== undefined
              ? { modelNumber: validated.modelNumber || null }
              : {}),
            ...(validated.manufacturer !== undefined
              ? { manufacturer: validated.manufacturer || null }
              : {}),
            ...(validated.status !== undefined ? { status: validated.status } : {}),
            ...(validated.serviceDueAt !== undefined
              ? { serviceDueAt: validated.serviceDueAt }
              : {}),
            ...(validated.lastServicedAt !== undefined
              ? { lastServicedAt: validated.lastServicedAt }
              : {}),
            ...(validated.notes !== undefined ? { notes: validated.notes || null } : {}),
          },
        })

        revalidatePath('/equipment')
        return item
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) => ({
        action: 'equipment.update',
        entity: 'Equipment',
        entityId: result.id,
        details: auditDetails(result.name),
      }),
    }
  )
}

export async function deleteEquipment(id: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const existing = await tx.equipment.findFirst({
          where: { id, organizationId },
          select: { id: true, name: true },
        })
        if (!existing) throw new Error('Equipment not found')

        await tx.equipment.delete({ where: { id } })
        revalidatePath('/equipment')
        return { id, name: existing.name }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.DELETE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) => ({
        action: 'equipment.delete',
        entity: 'Equipment',
        entityId: result.id,
        details: auditDetails(result.name),
      }),
    }
  )
}
