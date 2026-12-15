'use server'

import { toSafeDate } from '@/lib/invoice-utils'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { createVehicleSchema, updateVehicleSchema } from '../Schema/vehicleSchema'
import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { auditDetails } from '@/lib/audit'
import { deleteStoredFile } from '@/lib/storage'
import { requireActiveSubscription } from '@/lib/features'
import { CORE_SERVICE_RECORD_SELECT } from '@/lib/schema-safe-select'

/**
 * A vehicle's customer has to belong to the same workshop.
 *
 * check:tenancy proves the vehicle query is scoped; it says nothing about the
 * customerId written into the row. The invoice resolves its customer *through*
 * the vehicle, so a vehicle pointed at another workshop's customer prints that
 * customer's name and address on this workshop's paperwork.
 */
async function assertCustomerInOrg(
  customerId: string | null | undefined,
  organizationId: string
): Promise<void> {
  if (!customerId) return
  // Declares the tenant for itself. Callers are already inside one, and
  // withTenant is reentrant, so this joins their transaction rather than
  // opening a second -- and the helper stays correct when called from
  // somewhere that is not.
  const customer = await withTenant(organizationId, (tx) =>
    tx.customer.findFirst({
      where: { id: customerId, organizationId },
      select: { id: true },
    })
  )
  if (!customer) throw new Error('Customer not found')
}

export async function getVehicles() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        return tx.vehicle.findMany({
          where: { organizationId, isArchived: false },
          include: {
            customer: { select: { id: true, name: true, company: true } },
            _count: {
              select: { serviceRecords: true, notes: true },
            },
          },
          orderBy: { updatedAt: 'desc' },
        })
      }),
    {
      readOnly: true,
      actionName: 'getVehicles',
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.VEHICLES }],
    }
  )
}

export async function getVehicle(vehicleId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const vehicle = await tx.vehicle.findFirst({
          where: { id: vehicleId, organizationId },
          include: {
            customer: { select: { id: true, name: true, company: true, email: true, phone: true } },
            serviceRecords: {
              orderBy: [
                { startDateTime: { sort: 'desc', nulls: 'last' } },
                { serviceDate: 'desc' },
              ],
              take: 10,
              select: {
                ...CORE_SERVICE_RECORD_SELECT,
                _count: { select: { partItems: true, laborItems: true } },
              },
            },
            notes: { orderBy: [{ isPinned: 'desc' }, { updatedAt: 'desc' }] },
            reminders: {
              orderBy: [{ isCompleted: 'asc' }, { dueDate: 'asc' }],
              select: {
                id: true,
                title: true,
                description: true,
                dueDate: true,
                dueMileage: true,
                isCompleted: true,
                createdAt: true,
              },
            },
            aiMessages: {
              select: { type: true, content: true, updatedAt: true },
            },
            _count: {
              select: {
                serviceRecords: true,
                notes: true,
                reminders: { where: { isCompleted: false } },
                findings: { where: { status: 'open' } },
              },
            },
          },
        })

        // Missing or foreign-org vehicle yields null rather than an error: the
        // page renders its not-found state, and this also runs during the
        // post-delete re-render of the vehicle route.
        return vehicle
      }),
    {
      readOnly: true,
      actionName: 'getVehicle',
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.VEHICLES }],
    }
  )
}

export async function getVehiclesPaginated(params: {
  page?: number
  pageSize?: number
  search?: string
  archived?: boolean
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const page = params.page || 1
        const pageSize = params.pageSize || 20
        const skip = (page - 1) * pageSize

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const where: any = { organizationId, isArchived: params.archived ?? false }

        if (params.search) {
          const words = params.search.trim().split(/\s+/).filter(Boolean)
          const fieldMatch = (word: string) => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const conditions: any[] = [
              { make: { contains: word, mode: 'insensitive' } },
              { model: { contains: word, mode: 'insensitive' } },
              { licensePlate: { contains: word, mode: 'insensitive' } },
              { vin: { contains: word, mode: 'insensitive' } },
              { customer: { name: { contains: word, mode: 'insensitive' } } },
            ]
            if (!isNaN(Number(word))) {
              conditions.push({ year: Number(word) })
            }
            return conditions
          }
          if (words.length > 1) {
            where.AND = words.map((word: string) => ({ OR: fieldMatch(word) }))
          } else {
            where.OR = fieldMatch(words[0])
          }
        }

        const [vehicles, total, archivedCount] = await Promise.all([
          tx.vehicle.findMany({
            where,
            include: {
              customer: { select: { id: true, name: true, company: true } },
              _count: { select: { serviceRecords: true } },
            },
            orderBy: (() => {
              const dir = params.sortOrder || 'desc'
              switch (params.sortBy) {
                case 'plate':
                  return { licensePlate: { sort: dir, nulls: 'last' as const } }
                // The column shows "year make model" as one value; sort by make,
                // then model, then year so identical models group together
                case 'vehicle':
                  return [{ make: dir }, { model: dir }, { year: dir }]
                case 'customer':
                  return { customer: { name: dir } }
                case 'mileage':
                  return { mileage: dir }
                case 'services':
                  return { serviceRecords: { _count: dir } }
                default:
                  return { updatedAt: 'desc' as const }
              }
            })(),
            skip,
            take: pageSize,
          }),
          tx.vehicle.count({ where }),
          tx.vehicle.count({ where: { organizationId, isArchived: true } }),
        ])

        return {
          vehicles,
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
          archivedCount,
        }
      }),
    {
      readOnly: true,
      actionName: 'getVehiclesPaginated',
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.VEHICLES }],
    }
  )
}

export async function createVehicle(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) => {
      await requireActiveSubscription(organizationId, 'create vehicles')
      return withTenant(organizationId, async (tx) => {
        const data = createVehicleSchema.parse(input)
        await assertCustomerInOrg(data.customerId, organizationId)

        const vehicle = await tx.vehicle.create({
          data: {
            ...data,
            purchaseDate: toSafeDate(data.purchaseDate) ?? null,
            customerId: data.customerId || null,
            userId,
            organizationId,
          },
        })
        after(() => {
          revalidatePath('/')
          revalidatePath('/vehicles')
        })
        return vehicle
      })
    },
    {
      requireSubscription: true,
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.VEHICLES },
      ],
      audit: ({ result }) => ({
        action: 'vehicle.create',
        entity: 'Vehicle',
        entityId: result.id,
        details: {
          key: 'vehicle_create',
          params: { year: result.year, make: result.make, model: result.model },
        },
        metadata: { vehicleId: result.id },
      }),
    }
  )
}

export async function updateVehicle(input: unknown) {
  return withAuth(
    async ({ organizationId, userId }) =>
      withTenant(organizationId, async (tx) => {
        const { id, ...data } = updateVehicleSchema.parse(input)

        // Fetch current record for display/diff
        const before = await tx.vehicle.findFirst({
          where: { id, organizationId },
          select: { year: true, make: true, model: true, licensePlate: true },
        })
        if (!before) throw new Error('Vehicle not found')

        // If image is being changed, delete the old file from disk
        if (data.imageUrl !== undefined) {
          const existing = await tx.vehicle.findFirst({
            where: { id, organizationId },
            select: { imageUrl: true },
          })
          if (existing?.imageUrl && existing.imageUrl !== data.imageUrl) {
            try {
              await deleteStoredFile(existing.imageUrl)
            } catch {
              // Old file may already be gone
            }
          }
        }

        await assertCustomerInOrg(data.customerId, organizationId)

        const updateResult = await tx.vehicle.updateMany({
          where: { id, organizationId },
          data: {
            ...data,
            vin: data.vin !== undefined ? data.vin || null : undefined,
            licensePlate: data.licensePlate !== undefined ? data.licensePlate || null : undefined,
            color: data.color !== undefined ? data.color || null : undefined,
            fuelType: data.fuelType !== undefined ? data.fuelType || null : undefined,
            transmission: data.transmission !== undefined ? data.transmission || null : undefined,
            engineSize: data.engineSize !== undefined ? data.engineSize || null : undefined,
            engineCode: data.engineCode !== undefined ? data.engineCode || null : undefined,
            purchaseDate: toSafeDate(data.purchaseDate),
            customerId: data.customerId !== undefined ? data.customerId || null : undefined,
          },
        })
        if (updateResult.count === 0) throw new Error('Vehicle not found')
        const vehicleDisplay = `${before.year} ${before.make} ${before.model}${before.licensePlate ? ` (${before.licensePlate})` : ''}`
        const changedKeys = Object.keys(data).filter(
          (k) => (data as Record<string, unknown>)[k] !== undefined
        )
        revalidatePath('/')
        revalidatePath('/vehicles')
        revalidatePath(`/vehicles/${id}`)
        return { id, count: updateResult.count, fields: changedKeys, vehicleDisplay }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.VEHICLES },
      ],
      audit: ({ result }) => ({
        action: 'vehicle.update',
        entity: 'Vehicle',
        entityId: result.id,
        details: result.fields.length
          ? auditDetails('vehicle_update', {
              name: result.vehicleDisplay,
              fields: result.fields.join(', '),
            })
          : auditDetails('vehicle_updateNoChanges', { name: result.vehicleDisplay }),
        metadata: {
          vehicleId: result.id,
          vehicleDisplay: result.vehicleDisplay,
          changed: result.fields,
        },
      }),
    }
  )
}

export async function deleteVehicle(vehicleId: string) {
  return withAuth(
    async ({ organizationId, userId }) =>
      withTenant(organizationId, async (tx) => {
        // Fetch vehicle with its attachments so we can clean up files
        const vehicle = await tx.vehicle.findFirst({
          where: { id: vehicleId, organizationId },
          select: {
            imageUrl: true,
            year: true,
            make: true,
            model: true,
            licensePlate: true,
            serviceRecords: {
              select: { attachments: { select: { fileUrl: true } } },
            },
          },
        })
        if (!vehicle) throw new Error('Vehicle not found')

        await tx.vehicle.deleteMany({ where: { id: vehicleId, organizationId } })

        // Clean up files from disk after DB deletion
        if (vehicle) {
          const filesToDelete: string[] = []
          if (vehicle.imageUrl) filesToDelete.push(vehicle.imageUrl)
          for (const sr of vehicle.serviceRecords) {
            for (const att of sr.attachments) {
              filesToDelete.push(att.fileUrl)
            }
          }
          for (const fileUrl of filesToDelete) {
            try {
              await deleteStoredFile(fileUrl)
            } catch {
              // File may already be gone
            }
          }
        }

        const vehicleDisplay = `${vehicle.year} ${vehicle.make} ${vehicle.model}${vehicle.licensePlate ? ` (${vehicle.licensePlate})` : ''}`
        revalidatePath('/')
        revalidatePath('/vehicles')
        return { vehicleId, vehicleDisplay }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.DELETE, subject: PermissionSubject.VEHICLES },
      ],
      audit: ({ result }) => ({
        action: 'vehicle.delete',
        entity: 'Vehicle',
        entityId: result.vehicleId,
        details: { key: 'vehicle_delete', params: { name: result.vehicleDisplay } },
        metadata: { vehicleId: result.vehicleId, vehicleDisplay: result.vehicleDisplay },
      }),
    }
  )
}

export async function searchVehicles(search?: string, limit = 20, offset = 0, customerId?: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const where: any = { organizationId, isArchived: false }
        if (customerId) where.customerId = customerId
        if (search) {
          const words = search.trim().split(/\s+/).filter(Boolean)
          const fieldMatch = (word: string) => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const conditions: any[] = [
              { make: { contains: word, mode: 'insensitive' } },
              { model: { contains: word, mode: 'insensitive' } },
              { licensePlate: { contains: word, mode: 'insensitive' } },
              { vin: { contains: word, mode: 'insensitive' } },
              { customer: { name: { contains: word, mode: 'insensitive' } } },
            ]
            if (!isNaN(Number(word))) {
              conditions.push({ year: Number(word) })
            }
            return conditions
          }
          if (words.length > 1) {
            where.AND = words.map((word) => ({ OR: fieldMatch(word) }))
          } else {
            where.OR = fieldMatch(words[0])
          }
        }
        return tx.vehicle.findMany({
          where,
          select: {
            id: true,
            make: true,
            model: true,
            year: true,
            licensePlate: true,
            customerId: true,
            customer: { select: { id: true, name: true } },
          },
          orderBy: { updatedAt: 'desc' },
          skip: offset,
          take: limit,
        })
      }),
    {
      readOnly: true,
      actionName: 'searchVehicles',
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.VEHICLES }],
    }
  )
}
