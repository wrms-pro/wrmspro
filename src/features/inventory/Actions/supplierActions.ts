'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { normalizeWebsiteUrl, WEBSITE_URL_MESSAGE } from '@/lib/normalize-url'

const createSupplierSchema = z.object({
  name: z.string().min(1, 'Supplier name is required').max(255),
  contactName: z.string().max(255).optional(),
  phone: z.string().max(50).optional(),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  // `www.abc.com` is accepted and stored as https://www.abc.com; anything that
  // cannot be an http(s) website is refused with a message saying what to type.
  website: z
    .string()
    .max(2048)
    .transform((val, ctx) => {
      const normalized = normalizeWebsiteUrl(val)
      if (normalized === null) {
        ctx.addIssue({ code: 'custom', message: WEBSITE_URL_MESSAGE })
        return z.NEVER
      }
      return normalized
    })
    .optional(),
  address: z.string().max(1000).optional(),
  notes: z.string().max(5000).optional(),
})

const updateSupplierSchema = createSupplierSchema.partial().extend({ id: z.string() })

/**
 * A supplier list is small in most workshops and unbounded in principle: an
 * importer, or a long history of one-off trade counters, and every row is
 * loaded into memory and serialised to the browser on every page view. Paged
 * like the other list actions, with the total alongside so a caller can tell
 * a full page from the end of the list.
 */
const SUPPLIER_PAGE_SIZE = 200

export async function getSuppliers(params?: {
  search?: string
  includeArchived?: boolean
  page?: number
}) {
  return withAuth(
    async ({ organizationId }) => {
      return withTenant(organizationId, async (tx) => {
        const where: Record<string, unknown> = { organizationId }
        if (!params?.includeArchived) where.isArchived = false
        if (params?.search) {
          const q = params.search.trim()
          where.OR = [
            { name: { contains: q, mode: 'insensitive' } },
            { contactName: { contains: q, mode: 'insensitive' } },
            { email: { contains: q, mode: 'insensitive' } },
          ]
        }
        const page = Math.max(1, params?.page ?? 1)
        const [suppliers, total] = await Promise.all([
          tx.supplier.findMany({
            where,
            orderBy: { name: 'asc' },
            skip: (page - 1) * SUPPLIER_PAGE_SIZE,
            take: SUPPLIER_PAGE_SIZE,
            include: { _count: { select: { inventoryParts: true, purchaseOrders: true } } },
          }),
          tx.supplier.count({ where }),
        ])
        return { suppliers, total, page, pageSize: SUPPLIER_PAGE_SIZE }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.SUPPLIERS },
      ],
    }
  )
}

export async function getSupplier(supplierId: string) {
  return withAuth(
    async ({ organizationId }) => {
      return withTenant(organizationId, async (tx) => {
        const supplier = await tx.supplier.findFirst({
          where: { id: supplierId, organizationId },
          include: {
            inventoryParts: {
              where: { isArchived: false },
              select: { id: true, name: true, partNumber: true, quantity: true, sellPrice: true },
              orderBy: { name: 'asc' },
            },
            purchaseOrders: {
              select: {
                id: true,
                poNumber: true,
                status: true,
                totalAmount: true,
                createdAt: true,
              },
              orderBy: { createdAt: 'desc' },
              take: 10,
            },
          },
        })
        if (!supplier) throw new Error('Supplier not found')
        return supplier
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.SUPPLIERS },
      ],
    }
  )
}

export async function createSupplier(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = createSupplierSchema.parse(input)
      const supplier = await withTenant(organizationId, (tx) =>
        tx.supplier.create({
          data: {
            name: data.name,
            contactName: data.contactName || undefined,
            phone: data.phone || undefined,
            email: data.email || undefined,
            website: data.website || undefined,
            address: data.address || undefined,
            notes: data.notes || undefined,
            organizationId,
          },
        })
      )
      revalidatePath('/inventory/suppliers')
      return supplier
    },
    {
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.SUPPLIERS },
      ],
      audit: ({ result }) => ({
        action: 'supplier.create',
        entity: 'Supplier',
        entityId: result.id,
        details: { key: 'supplier_create', params: { name: result.name } },
        metadata: { supplierId: result.id },
      }),
    }
  )
}

export async function updateSupplier(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = updateSupplierSchema.parse(input)
      const { id, ...updateData } = data
      const result = await withTenant(organizationId, (tx) =>
        tx.supplier.updateMany({
          where: { id, organizationId },
          data: {
            name: updateData.name,
            contactName:
              updateData.contactName !== undefined ? updateData.contactName || null : undefined,
            phone: updateData.phone !== undefined ? updateData.phone || null : undefined,
            email: updateData.email !== undefined ? updateData.email || null : undefined,
            website: updateData.website !== undefined ? updateData.website || null : undefined,
            address: updateData.address !== undefined ? updateData.address || null : undefined,
            notes: updateData.notes !== undefined ? updateData.notes || null : undefined,
          },
        })
      )
      if (result.count === 0) throw new Error('Supplier not found')
      revalidatePath('/inventory/suppliers')
      return { supplierId: id, updated: true }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SUPPLIERS },
      ],
      audit: ({ result }) => ({
        action: 'supplier.update',
        entity: 'Supplier',
        entityId: result.supplierId,
        details: { key: 'supplier_update', params: { id: result.supplierId } },
        metadata: { supplierId: result.supplierId },
      }),
    }
  )
}

export async function archiveSupplier(supplierId: string) {
  return withAuth(
    async ({ organizationId }) => {
      const supplier = await withTenant(organizationId, async (tx) => {
        const s = await tx.supplier.findFirst({
          where: { id: supplierId, organizationId },
          select: { name: true },
        })
        if (!s) throw new Error('Supplier not found')
        await tx.supplier.updateMany({
          where: { id: supplierId, organizationId },
          data: { isArchived: true },
        })
        return s
      })
      revalidatePath('/inventory/suppliers')
      return { supplierId, supplierName: supplier.name }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.DELETE, subject: PermissionSubject.SUPPLIERS },
      ],
      audit: ({ result }) => ({
        action: 'supplier.archive',
        entity: 'Supplier',
        entityId: result.supplierId,
        details: { key: 'supplier_archive', params: { name: result.supplierName } },
        metadata: { supplierId: result.supplierId },
      }),
    }
  )
}

export async function deleteSupplier(supplierId: string) {
  return withAuth(
    async ({ organizationId }) => {
      return withTenant(organizationId, async (tx) => {
        const supplier = await tx.supplier.findFirst({
          where: { id: supplierId, organizationId },
          select: { name: true, _count: { select: { purchaseOrders: true } } },
        })
        if (!supplier) throw new Error('Supplier not found')
        if (supplier._count.purchaseOrders > 0) {
          throw new Error(
            `This supplier has ${supplier._count.purchaseOrders} purchase order${supplier._count.purchaseOrders === 1 ? '' : 's'}. Archive the supplier instead, or reassign the orders first.`
          )
        }
        await tx.inventoryPart.updateMany({
          where: { supplierId, organizationId },
          data: { supplierId: null },
        })
        await tx.supplier.delete({ where: { id: supplierId } })
        revalidatePath('/inventory/suppliers')
        return { supplierId, supplierName: supplier.name }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.DELETE, subject: PermissionSubject.SUPPLIERS },
      ],
      audit: ({ result }) => ({
        action: 'supplier.delete',
        entity: 'Supplier',
        entityId: result.supplierId,
        details: { key: 'supplier_delete', params: { name: result.supplierName } },
        metadata: { supplierId: result.supplierId },
      }),
    }
  )
}
