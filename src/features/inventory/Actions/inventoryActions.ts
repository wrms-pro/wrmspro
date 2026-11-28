'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import {
  createInventoryPartSchema,
  updateInventoryPartSchema,
  adjustStockSchema,
} from '../Schema/inventorySchema'
import { onInventoryChanged } from '../Lib/onInventoryChanged'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { normalizeBarcode, withBarcodeConflictMessage } from '../Lib/barcode'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { recordAbsoluteStockChange } from '../Lib/reconcileStock'
import { moneyFromColumn } from '@/lib/money-prisma'
import { deleteStoredFile } from '@/lib/storage'
import { requireActiveSubscription } from '@/lib/features'

export async function getInventoryPartsPaginated(params: {
  page?: number
  pageSize?: number
  search?: string
  category?: string
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
  /** Restrict to parts at or below their reorder point. */
  lowStock?: boolean
}) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const page = params.page || 1
      const pageSize = params.pageSize || 20
      const skip = (page - 1) * pageSize
      const mode = 'insensitive' as Prisma.QueryMode

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const where: any = { organizationId, isArchived: false }

      if (params.search) {
        const q = params.search.trim()
        where.OR = [
          { name: { contains: q, mode } },
          { partNumber: { contains: q, mode } },
          { barcode: { contains: q, mode } },
          { description: { contains: q, mode } },
          { location: { contains: q, mode } },
          // Search by supplier name through the relation
          { supplier: { name: { contains: q, mode } } },
        ]
      }

      if (params.category && params.category !== 'all') {
        where.category = params.category
      }

      if (params.lowStock) {
        // Prisma cannot compare two columns of the same row in a `where`, so the
        // matching ids are resolved in SQL first. The low-stock set is small by
        // definition (parts at or below their reorder point), so the extra query
        // stays cheap and pagination/sorting below is unaffected.
        // Same rule as isLow() in Lib/lowStockAlerts and the dashboard count:
        // the part's own reorder point wins, else the org-wide default.
        const thresholdRow = await withTenant(organizationId, (tx) =>
          tx.appSetting.findFirst({
            where: { organizationId, key: SETTING_KEYS.LOW_STOCK_DEFAULT_THRESHOLD },
            select: { value: true },
          })
        )
        const parsedDefault = Number(thresholdRow?.value)
        const lowStockDefault =
          Number.isFinite(parsedDefault) && parsedDefault > 0 ? parsedDefault : 0

        const lowRows = await withTenant(
          organizationId,
          (tx) =>
            tx.$queryRaw<{ id: string }[]>`
        SELECT "id"
        FROM "inventory_parts"
        WHERE "organizationId" = ${organizationId}
          AND "isArchived" = false
          AND COALESCE(NULLIF("minQuantity", 0), ${lowStockDefault}) > 0
          AND "quantity" <= COALESCE(NULLIF("minQuantity", 0), ${lowStockDefault})
      `
        )
        where.id = { in: lowRows.map((r) => r.id) }
      }

      const dir = params.sortOrder || 'desc'
      const sortableColumns = [
        'name',
        'partNumber',
        'category',
        'quantity',
        'unitCost',
        'sellPrice',
        'supplier',
        'location',
        'updatedAt',
      ]
      const sortColumn =
        params.sortBy && sortableColumns.includes(params.sortBy) ? params.sortBy : 'updatedAt'

      // Page and count together: read apart, the total can describe a
      // different set of rows from the one on screen.
      const orderBy =
        sortColumn === 'supplier'
          ? { supplier: { name: dir as 'asc' | 'desc' } }
          : { [sortColumn]: dir as 'asc' | 'desc' }

      const [parts, total] = await withTenant(organizationId, async (tx) => [
        await tx.inventoryPart.findMany({
          where,
          orderBy,
          skip,
          take: pageSize,
          include: {
            gallery: { orderBy: { sortOrder: 'asc' } },
            supplier: { select: { id: true, name: true } },
          },
        }),
        await tx.inventoryPart.count({ where }),
      ])

      return {
        parts,
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.INVENTORY },
      ],
    }
  )
}

export async function getInventoryPart(partId: string) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const part = await withTenant(organizationId, (tx) =>
        tx.inventoryPart.findFirst({
          where: { id: partId, organizationId },
          include: { gallery: { orderBy: { sortOrder: 'asc' } } },
        })
      )
      if (!part) throw new Error('Part not found')
      return part
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.INVENTORY },
      ],
    }
  )
}

/**
 * A supplier id from the client must name one of this workshop's suppliers.
 * The foreign key only proves the row exists somewhere; without this a part
 * could be linked to another workshop's supplier and print its name.
 */
async function assertSupplierInOrg(
  supplierId: string | null | undefined,
  organizationId: string
): Promise<void> {
  if (!supplierId) return
  const supplier = await withTenant(organizationId, (tx) =>
    tx.supplier.findFirst({ where: { id: supplierId, organizationId }, select: { id: true } })
  )
  if (!supplier) throw new Error('Supplier not found')
}

export async function createInventoryPart(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) => {
      await requireActiveSubscription(organizationId, 'create inventory parts')
      const data = createInventoryPartSchema.parse(input)
      await assertSupplierInOrg(data.supplierId, organizationId)
      const { gallery, ...rest } = data
      const barcode = normalizeBarcode(rest.barcode)
      const part = await withTenant(organizationId, async (tx) => {
        const created = await withBarcodeConflictMessage(organizationId, barcode, () =>
          tx.inventoryPart.create({
            data: {
              ...rest,
              partNumber: rest.partNumber || undefined,
              unit: rest.unit?.trim() || undefined,
              barcode: barcode ?? undefined,
              description: rest.description || undefined,
              category: rest.category || undefined,
              supplierId: rest.supplierId ?? undefined,
              imageUrl: gallery?.[0]?.url || undefined,
              location: rest.location || undefined,
              userId,
              organizationId,
            },
          })
        )

        // Same transaction as the part itself: a part created without the
        // images the operator attached is a partial write they cannot see.
        if (gallery && gallery.length > 0) {
          await tx.storedImage.createMany({
            data: gallery.map((img, i) => ({
              url: img.url,
              fileName: img.fileName || null,
              description: img.description || null,
              sortOrder: i,
              inventoryPartId: created.id,
            })),
          })
        }
        return created
      })

      await onInventoryChanged(organizationId)
      return part
    },
    {
      requireSubscription: true,
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.INVENTORY },
      ],
      audit: ({ result }) => ({
        action: 'inventory.create',
        entity: 'InventoryPart',
        entityId: result.id,
        details: { key: 'inventory_create', params: { name: result.name } },
        metadata: { partId: result.id },
      }),
    }
  )
}

export async function updateInventoryPart(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const data = updateInventoryPartSchema.parse(input)
      const { id, gallery: galleryData, ...updateData } = data

      // The part has to be this workshop's before anything below runs. The
      // gallery work used to look the images up by part id alone and unlink
      // and replace them before the org-scoped update at the end ever ran, so
      // another workshop's part id was enough to wipe its gallery.
      const owned = await withTenant(organizationId, (tx) =>
        tx.inventoryPart.findFirst({ where: { id, organizationId }, select: { id: true } })
      )
      if (!owned) {
        throw new Error('Part not found')
      }
      await assertSupplierInOrg(updateData.supplierId, organizationId)

      // Handle gallery updates
      if (galleryData !== undefined) {
        // Clean up old files that are no longer in the gallery
        const existingImages = await withTenant(organizationId, (tx) =>
          tx.storedImage.findMany({
            where: { inventoryPartId: id, inventoryPart: { organizationId } },
          })
        )
        const newUrls = new Set(galleryData.map((g) => g.url))

        // Unlinking happens before the write and outside any transaction.
        // Deleting a file cannot be rolled back, and holding a transaction open
        // across disk or network work is how a pool of ten runs out.
        for (const old of existingImages) {
          if (!newUrls.has(old.url)) {
            try {
              await deleteStoredFile(old.url)
            } catch {
              /* already gone */
            }
          }
        }

        // The replacement is one write. Before, a failure between the delete
        // and the create left the part with no gallery at all -- the rows gone
        // and the files already unlinked above.
        await withTenant(organizationId, async (tx) => {
          await tx.storedImage.deleteMany({ where: { inventoryPartId: id } })
          if (galleryData.length > 0) {
            await tx.storedImage.createMany({
              data: galleryData.map((img, i) => ({
                url: img.url,
                fileName: img.fileName || null,
                description: img.description || null,
                sortOrder: i,
                inventoryPartId: id,
              })),
            })
          }
          // Update imageUrl for backward compat
          await tx.inventoryPart.updateMany({
            where: { id, organizationId },
            data: { imageUrl: galleryData[0]?.url || null },
          })
        })
      }

      const nextBarcode =
        updateData.barcode !== undefined ? normalizeBarcode(updateData.barcode) : undefined
      const result = await withBarcodeConflictMessage(organizationId, nextBarcode ?? null, () =>
        withTenant(organizationId, (tx) =>
          tx.inventoryPart.updateMany({
            where: { id, organizationId },
            data: {
              ...updateData,
              partNumber:
                updateData.partNumber !== undefined ? updateData.partNumber || null : undefined,
              unit: updateData.unit !== undefined ? updateData.unit.trim() || null : undefined,
              barcode: nextBarcode,
              description:
                updateData.description !== undefined ? updateData.description || null : undefined,
              category: updateData.category !== undefined ? updateData.category || null : undefined,
              supplierId:
                updateData.supplierId !== undefined ? updateData.supplierId || null : undefined,
              location: updateData.location !== undefined ? updateData.location || null : undefined,
            },
          })
        )
      )
      if (result.count === 0) throw new Error('Part not found')
      await onInventoryChanged(organizationId)
      return { updated: true, partId: id }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.INVENTORY },
      ],
      audit: ({ result }) => ({
        action: 'inventory.update',
        entity: 'InventoryPart',
        entityId: result.partId,
        details: { key: 'inventory_update', params: { id: result.partId } },
        metadata: { partId: result.partId },
      }),
    }
  )
}

export async function deleteInventoryPart(partId: string) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const [part, result] = await withTenant(organizationId, async (tx) => [
        await tx.inventoryPart.findFirst({
          where: { id: partId, organizationId },
          select: { imageUrl: true, gallery: { select: { url: true } } },
        }),
        // In the same transaction as the read above: the files to unlink are
        // taken from the row being deleted, and reading them separately leaves
        // a window where the row goes first and the uploads are orphaned.
        await tx.inventoryPart.deleteMany({
          where: { id: partId, organizationId },
        }),
      ])
      if (result.count === 0) throw new Error('Part not found')

      if (part) {
        const allUrls = [part.imageUrl, ...part.gallery.map((g) => g.url)].filter(
          Boolean
        ) as string[]
        // Deduplicate URLs before deleting files
        const uniqueUrls = [...new Set(allUrls)]
        for (const url of uniqueUrls) {
          try {
            await deleteStoredFile(url)
          } catch {
            /* already gone */
          }
        }
      }

      await onInventoryChanged(organizationId)
      return { deleted: true, partId }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.DELETE, subject: PermissionSubject.INVENTORY },
      ],
      audit: ({ result }) => ({
        action: 'inventory.delete',
        entity: 'InventoryPart',
        entityId: result.partId,
        details: { key: 'inventory_delete', params: { id: result.partId } },
        metadata: { partId: result.partId },
      }),
    }
  )
}

export async function deleteInventoryParts(partIds: string[]) {
  return withAuth(
    async ({ userId, organizationId }) => {
      if (partIds.length === 0) throw new Error('No parts selected')

      // Gather image URLs before deleting
      const [parts, result] = await withTenant(organizationId, async (tx) => [
        await tx.inventoryPart.findMany({
          where: { id: { in: partIds }, organizationId },
          select: { imageUrl: true, gallery: { select: { url: true } } },
        }),
        // In the same transaction as the read: the files to unlink come from
        // the rows being deleted, and reading them separately leaves a window
        // where the rows go first and the uploads are orphaned.
        await tx.inventoryPart.deleteMany({
          where: { id: { in: partIds }, organizationId },
        }),
      ])

      // Clean up associated image files
      const allUrls = parts
        .flatMap((part) => [part.imageUrl, ...part.gallery.map((g) => g.url)])
        .filter(Boolean) as string[]
      const uniqueUrls = [...new Set(allUrls)]
      for (const url of uniqueUrls) {
        try {
          await deleteStoredFile(url)
        } catch {
          /* already gone */
        }
      }

      await onInventoryChanged(organizationId)
      return { deleted: result.count }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.DELETE, subject: PermissionSubject.INVENTORY },
      ],
      audit: ({ result }) => ({
        action: 'inventory.bulkDelete',
        entity: 'InventoryPart',
        entityId: partIds.join(','),
        details: { key: 'inventory_bulkDelete', params: { count: result.deleted } },
        metadata: { partIds, deleted: result.deleted },
      }),
    }
  )
}

export async function adjustInventoryStock(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const { id, adjustment } = adjustStockSchema.parse(input)

      // In a transaction, and through recordAbsoluteStockChange, for three
      // reasons this had none of:
      //
      //   1. It wrote no StockMovement. This is the one action whose whole
      //      purpose is adjusting stock -- a stocktake, damage, a miscount --
      //      and it left no trace, so the ledger stopped describing the shelf
      //      and every later `quantityAfter` was a balance the history could
      //      not account for.
      //   2. findFirst-then-update is read-modify-write with nothing holding
      //      the row. Two adjustments racing both read the same starting
      //      quantity and the second silently discards the first.
      //   3. `part.quantity + adjustment` is float addition, and stock has
      //      been DOUBLE PRECISION since the fractional-units migration, so a
      //      litre-priced part really can hold 0.1.
      //
      // recordAbsoluteStockChange does the update and the ledger row in one
      // statement pair, deriving the delta in SQL. It was written for exactly
      // this ("a manual edit on the inventory screen") and had no callers.
      const quantity = await withTenant(organizationId, async (tx) => {
        const part = await tx.inventoryPart.findFirst({
          where: { id, organizationId },
          select: { quantity: true },
        })
        if (!part) throw new Error('Part not found')

        const newQuantity = moneyFromColumn(part.quantity)
          .add(moneyFromColumn(adjustment))
          .toNumber()
        if (newQuantity < 0) throw new Error('Insufficient stock')

        const applied = await recordAbsoluteStockChange(tx, organizationId, id, newQuantity, {
          reason: 'manual_adjustment',
          userId,
        })
        if (!applied) throw new Error('Part not found')

        return newQuantity
      })

      await onInventoryChanged(organizationId)
      return { quantity, adjustment }
    },
    {
      // ADJUST, not UPDATE. Changing what is on the shelf is a different power
      // from changing how a part is described, and this action is the only way
      // to do it -- the edit form routes a changed quantity here rather than
      // writing the column. Existing roles were granted `adjust inventory`
      // alongside `update inventory` by migration, so nobody lost the ability
      // they had; untick it to actually separate the two.
      requiredPermissions: [
        { action: PermissionAction.ADJUST, subject: PermissionSubject.INVENTORY },
      ],
      // Writing off stock with no audit entry was the other half of the gap:
      // the movement ledger says the quantity changed and by how much, and
      // nothing said who asked for it or from which screen.
      audit: ({ result }) => ({
        action: 'inventory.adjustStock',
        entity: 'InventoryPart',
        entityId: adjustedPartId(input),
        details: {
          key: 'inventory_adjustStock',
          params: { adjustment: result.adjustment, quantity: result.quantity },
        },
        metadata: { adjustment: result.adjustment, quantityAfter: result.quantity },
      }),
    }
  )
}

/**
 * The part id from an already-validated adjustment payload.
 *
 * `audit` runs outside the action body and does not receive its input, so the
 * id is re-read here rather than threaded through the result -- which would
 * mean the action returning a field only the audit builder uses.
 */
function adjustedPartId(input: unknown): string {
  const parsed = adjustStockSchema.safeParse(input)
  return parsed.success ? parsed.data.id : ''
}

export async function getInventoryCategories() {
  return withAuth(
    async ({ userId, organizationId }) => {
      const results = await withTenant(organizationId, (tx) =>
        tx.inventoryPart.findMany({
          where: { organizationId, category: { not: null }, isArchived: false },
          select: { category: true },
          distinct: ['category'],
          orderBy: { category: 'asc' },
        })
      )
      return results.map((r) => r.category).filter(Boolean) as string[]
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.INVENTORY },
      ],
    }
  )
}

export async function getInventoryPartsList() {
  return withAuth(
    async ({ userId, organizationId }) => {
      // Include out-of-stock and backordered (negative) parts too — the picker
      // shows their stock state so a part can still be added to a work order
      // when depleted (which then correctly drives stock negative / backorder).
      return withTenant(organizationId, (tx) =>
        tx.inventoryPart.findMany({
          where: { organizationId, isArchived: false },
          select: {
            id: true,
            partNumber: true,
            barcode: true,
            name: true,
            description: true,
            unit: true,
            unitCost: true,
            sellPrice: true,
            quantity: true,
            category: true,
            gallery: {
              select: { id: true, url: true, sortOrder: true },
              orderBy: { sortOrder: 'asc' },
            },
          },
          orderBy: { name: 'asc' },
        })
      )
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.INVENTORY },
      ],
    }
  )
}

const applyMarkupSchema = z.object({
  multiplier: z.number().positive('Multiplier must be greater than 0'),
  overrideExisting: z.boolean().default(false),
})

export async function applyMarkupToAll(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const { multiplier, overrideExisting } = applyMarkupSchema.parse(input)

      // Use raw SQL to avoid Prisma's @updatedAt auto-update which changes sort order
      const result = await withTenant(
        organizationId,
        (tx) =>
          tx.$executeRaw`
      UPDATE "inventory_parts"
      SET "sellPrice" = ROUND(("unitCost" * ${multiplier})::numeric, 2)
      WHERE "organizationId" = ${organizationId}
        AND "isArchived" = false
        ${overrideExisting ? Prisma.sql`` : Prisma.sql`AND ("sellPrice" = 0 OR "sellPrice" IS NULL)`}
    `
      )

      await onInventoryChanged(organizationId)
      return { updated: result }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.INVENTORY },
      ],
    }
  )
}

export async function deleteOrphanedUploads(fileUrls: string[]) {
  return withAuth(async ({ organizationId }) => {
    for (const url of fileUrls) {
      // Only allow deleting files belonging to this org's inventory folder
      if (!url.includes(`/${organizationId}/inventory/`)) continue
      try {
        await deleteStoredFile(url)
      } catch {
        // File may already be gone — ignore
      }
    }
    return { success: true }
  })
}

/**
 * Whether low-stock tracking can produce results at all: either the org has a
 * default reorder point, or at least one part defines its own.
 *
 * Used to tell "nothing is low right now" apart from "nothing is being
 * watched", so the Low filter can explain an empty result instead of just
 * showing a blank table.
 */
export async function hasAnyReorderPoint() {
  return withAuth(
    async ({ organizationId }) => {
      const setting = await withTenant(organizationId, (tx) =>
        tx.appSetting.findFirst({
          where: { organizationId, key: SETTING_KEYS.LOW_STOCK_DEFAULT_THRESHOLD },
          select: { value: true },
        })
      )
      if ((Number(setting?.value) || 0) > 0) return true

      const configured = await withTenant(organizationId, (tx) =>
        tx.inventoryPart.count({
          where: { organizationId, isArchived: false, minQuantity: { gt: 0 } },
        })
      )
      return configured > 0
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.INVENTORY },
      ],
    }
  )
}
