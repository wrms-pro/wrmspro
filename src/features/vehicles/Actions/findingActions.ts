'use server'

import { db } from '@/lib/db'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import {
  createFindingSchema,
  updateFindingSchema,
  resolveFindingSchema,
} from '../Schema/findingSchema'
import { revalidatePath } from 'next/cache'

export async function getObservationsPaginated(params: {
  page?: number
  pageSize?: number
  search?: string
  status?: string
  severity?: string
}) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const page = params.page || 1
        const pageSize = params.pageSize || 25
        const skip = (page - 1) * pageSize

        const search = params.search?.trim()
        // VehicleFinding has no organizationId of its own — findings are always
        // vehicle-scoped, so the org check must go through the vehicle relation.
        const where = {
          vehicle: { organizationId },
          ...(params.status && params.status !== 'all' ? { status: params.status } : {}),
          ...(params.severity && params.severity !== 'all' ? { severity: params.severity } : {}),
          ...(search
            ? {
                OR: [
                  { description: { contains: search, mode: 'insensitive' as const } },
                  { notes: { contains: search, mode: 'insensitive' as const } },
                  { vehicle: { licensePlate: { contains: search, mode: 'insensitive' as const } } },
                  { vehicle: { make: { contains: search, mode: 'insensitive' as const } } },
                  { vehicle: { model: { contains: search, mode: 'insensitive' as const } } },
                ],
              }
            : {}),
        }

        const [records, total] = await Promise.all([
          tx.vehicleFinding.findMany({
            where,
            include: {
              vehicle: {
                select: {
                  id: true,
                  make: true,
                  model: true,
                  year: true,
                  licensePlate: true,
                },
              },
              serviceRecord: { select: { id: true, title: true } },
              resolvedServiceRecord: { select: { id: true, title: true } },
            },
            orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
            skip,
            take: pageSize,
          }),
          tx.vehicleFinding.count({ where }),
        ])

        return {
          records,
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
        }
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.VEHICLES }],
    }
  )
}

export async function getRecentObservations(limit = 10) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        return tx.vehicleFinding.findMany({
          where: {
            status: 'open',
            vehicle: { organizationId },
          },
          include: {
            vehicle: {
              select: {
                id: true,
                make: true,
                model: true,
                year: true,
                licensePlate: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: limit,
        })
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.VEHICLES }],
    }
  )
}

export async function getServiceFindings(serviceRecordId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        return tx.vehicleFinding.findMany({
          where: {
            serviceRecordId,
            vehicle: { organizationId },
          },
          orderBy: { createdAt: 'desc' },
        })
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.VEHICLES }],
    }
  )
}

export async function getVehicleFindings(
  vehicleId: string,
  params: { page?: number; pageSize?: number }
) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const page = params.page || 1
        const pageSize = params.pageSize || 10
        const skip = (page - 1) * pageSize

        const vehicle = await tx.vehicle.findFirst({
          where: { id: vehicleId, organizationId },
        })
        // Deleted or foreign-org vehicle: empty result instead of an error, since
        // this runs during the post-delete re-render of the vehicle page.
        if (!vehicle) {
          return { records: [], total: 0, page, pageSize, totalPages: 0 }
        }

        const [records, total] = await Promise.all([
          tx.vehicleFinding.findMany({
            where: { vehicleId },
            include: {
              serviceRecord: { select: { id: true, title: true } },
              resolvedServiceRecord: { select: { id: true, title: true } },
            },
            orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
            skip,
            take: pageSize,
          }),
          tx.vehicleFinding.count({ where: { vehicleId } }),
        ])

        return {
          records,
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
        }
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.VEHICLES }],
    }
  )
}

export async function createFinding(input: unknown) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const data = createFindingSchema.parse(input)
        const vehicle = await tx.vehicle.findFirst({
          where: { id: data.vehicleId, organizationId },
        })
        if (!vehicle) throw new Error('Vehicle not found')

        const finding = await tx.vehicleFinding.create({ data })
        revalidatePath(`/vehicles/${data.vehicleId}`)
        revalidatePath('/')
        return finding
      }),
    {
      requiredPermissions: [
        {
          action: PermissionAction.UPDATE,
          subject: PermissionSubject.VEHICLES,
        },
      ],
      audit: ({ result }) => ({
        action: 'finding.create',
        entity: 'VehicleFinding',
        entityId: result.id,
        details: {
          key: 'finding_create',
          params: { description: result.description, vehicleId: result.vehicleId },
        },
        metadata: { findingId: result.id, vehicleId: result.vehicleId },
      }),
    }
  )
}

export async function updateFinding(input: unknown) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const { id, ...data } = updateFindingSchema.parse(input)
        const finding = await tx.vehicleFinding.findFirst({
          where: { id, vehicle: { organizationId } },
        })
        if (!finding) throw new Error('Finding not found')

        const updated = await tx.vehicleFinding.update({
          where: { id },
          data: {
            ...data,
            notes: data.notes !== undefined ? data.notes || null : undefined,
          },
        })
        revalidatePath(`/vehicles/${finding.vehicleId}`)
        revalidatePath('/')
        return updated
      }),
    {
      requiredPermissions: [
        {
          action: PermissionAction.UPDATE,
          subject: PermissionSubject.VEHICLES,
        },
      ],
      audit: ({ result }) => ({
        action: 'finding.update',
        entity: 'VehicleFinding',
        entityId: result.id,
        details: { key: 'finding_update', params: { description: result.description } },
        metadata: { findingId: result.id, vehicleId: result.vehicleId },
      }),
    }
  )
}

export async function resolveFinding(input: unknown) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const data = resolveFindingSchema.parse(input)
        const finding = await tx.vehicleFinding.findFirst({
          where: { id: data.id, vehicle: { organizationId } },
        })
        if (!finding) throw new Error('Finding not found')

        // The finding is scoped above; the work order it points at is not.
        if (data.resolvedServiceRecordId) {
          const record = await tx.serviceRecord.findFirst({
            where: { id: data.resolvedServiceRecordId, organizationId },
            select: { id: true },
          })
          if (!record) throw new Error('Service record not found')
        }

        const updated = await tx.vehicleFinding.update({
          where: { id: data.id },
          data: {
            status: 'resolved',
            resolvedServiceRecordId: data.resolvedServiceRecordId || null,
          },
        })
        revalidatePath(`/vehicles/${finding.vehicleId}`)
        revalidatePath('/')
        return updated
      }),
    {
      requiredPermissions: [
        {
          action: PermissionAction.UPDATE,
          subject: PermissionSubject.VEHICLES,
        },
      ],
      audit: ({ result }) => ({
        action: 'finding.resolve',
        entity: 'VehicleFinding',
        entityId: result.id,
        details: { key: 'finding_resolve', params: { description: result.description } },
        metadata: { findingId: result.id, vehicleId: result.vehicleId },
      }),
    }
  )
}

export async function deleteFinding(findingId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const finding = await tx.vehicleFinding.findFirst({
          where: { id: findingId, vehicle: { organizationId } },
        })
        if (!finding) throw new Error('Finding not found')

        await tx.vehicleFinding.delete({ where: { id: findingId } })
        revalidatePath(`/vehicles/${finding.vehicleId}`)
        revalidatePath('/')
        return { findingId }
      }),
    {
      requiredPermissions: [
        {
          action: PermissionAction.UPDATE,
          subject: PermissionSubject.VEHICLES,
        },
      ],
      audit: ({ result }) => ({
        action: 'finding.delete',
        entity: 'VehicleFinding',
        entityId: result.findingId,
        details: { key: 'finding_delete', params: { id: result.findingId } },
        metadata: { findingId: result.findingId },
      }),
    }
  )
}
