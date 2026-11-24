'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { revalidatePath } from 'next/cache'
import { logAudit } from '@/lib/audit'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { parseCsv } from '../Lib/csvParser'
import {
  type ImportEntityType,
  guessColumnMapping,
  validateRow,
  ENTITY_FIELDS,
} from '../Lib/importEngine'

export interface ImportPreviewResult {
  batchId: string
  entityType: ImportEntityType
  filename: string
  headers: string[]
  sampleRows: Record<string, string>[]
  suggestedMapping: Record<string, string>
  availableFields: { field: string; label: string; required: boolean }[]
  totalRows: number
}

/**
 * Creates an import batch, parses headers and first 5 sample rows, and returns suggested mappings.
 */
export async function createImportBatch(
  entityType: ImportEntityType,
  filename: string,
  rawCsv: string
) {
  return withAuth(
    async ({ organizationId, userId }) => {
      const parsed = parseCsv(rawCsv)

      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        throw new Error('The spreadsheet appears to be empty or has no recognizable data rows.')
      }

      const suggestedMapping = guessColumnMapping(parsed.headers, entityType)
      const sampleRows = parsed.rows.slice(0, 5)

      const batch = await withTenant(organizationId, async (tx) => {
        return tx.importBatch.create({
          data: {
            organizationId,
            entityType,
            filename,
            status: 'previewing',
            totalRows: parsed.totalRows,
            columnMapping: suggestedMapping,
            metadata: {
              headers: parsed.headers,
              rawCsvPreview: parsed.rows.slice(0, 200), // store up to 200 rows for immediate execution
            },
            createdById: userId,
          },
        })
      })

      await logAudit(
        { userId, organizationId },
        {
          action: 'import.batch.create',
          message: `Created import batch for ${parsed.totalRows} ${entityType} rows`,
          metadata: { batchId: batch.id, entityType, filename, totalRows: parsed.totalRows },
        }
      )

      const preview: ImportPreviewResult = {
        batchId: batch.id,
        entityType,
        filename,
        headers: parsed.headers,
        sampleRows,
        suggestedMapping,
        availableFields: ENTITY_FIELDS[entityType],
        totalRows: parsed.totalRows,
      }

      return preview
    },
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
    }
  )
}

/**
 * Validates and executes an import batch (with optional dry-run mode).
 */
export async function executeImportBatch(
  batchId: string,
  columnMapping: Record<string, string>,
  dryRun = false
) {
  return withAuth(async ({ organizationId, userId }) => {
    return withTenant(organizationId, async (tx) => {
      const batch = await tx.importBatch.findFirst({
        where: { id: batchId, organizationId },
      })

      if (!batch) {
        throw new Error('Import batch not found.')
      }

      const metadata = (batch.metadata ?? {}) as { rawCsvPreview?: Record<string, string>[] }
      const rows = metadata.rawCsvPreview ?? []

      const validated = rows.map((r, i) =>
        validateRow(r, columnMapping, batch.entityType as ImportEntityType, i + 1)
      )

      const validRows = validated.filter((v) => v.valid)
      const invalidRows = validated.filter((v) => !v.valid)

      if (dryRun) {
        return {
          dryRun: true,
          totalRows: rows.length,
          validCount: validRows.length,
          errorCount: invalidRows.length,
          errors: invalidRows.slice(0, 20).map((e) => ({
            row: e.rowNumber,
            errors: e.errors,
          })),
        }
      }

      // Execute actual database insertion
      let importedCount = 0
      const createdIds: string[] = []

      if (batch.entityType === 'customers') {
        for (const row of validRows) {
          const d = row.data as {
            name: string
            email?: string
            phone?: string
            address?: string
            customerNumber?: string
            notes?: string
          }
          const created = await tx.customer.create({
            data: {
              organizationId,
              userId,
              name: d.name,
              email: d.email || null,
              phone: d.phone || null,
              address: d.address || null,
              customerNumber: d.customerNumber || null,
              notes: d.notes || null,
            },
          })
          createdIds.push(created.id)
          importedCount++
        }
      } else if (batch.entityType === 'vehicles') {
        for (const row of validRows) {
          const d = row.data as {
            make: string
            model: string
            year?: number
            vin?: string
            licensePlate?: string
            mileage?: number
            color?: string
            fuelType?: string
            engineSize?: string
          }
          const created = await tx.vehicle.create({
            data: {
              organizationId,
              userId,
              make: d.make,
              model: d.model,
              year: d.year || new Date().getFullYear(),
              vin: d.vin || null,
              licensePlate: d.licensePlate || null,
              mileage: d.mileage || 0,
              color: d.color || null,
              fuelType: d.fuelType || 'gasoline',
              engineSize: d.engineSize || null,
            },
          })
          createdIds.push(created.id)
          importedCount++
        }
      } else if (batch.entityType === 'inventory') {
        for (const row of validRows) {
          const d = row.data as {
            name: string
            partNumber?: string
            description?: string
            cost?: number
            unitPrice?: number
            quantity?: number
            category?: string
            barcode?: string
          }
          const created = await tx.inventoryPart.create({
            data: {
              organizationId,
              userId,
              name: d.name,
              partNumber: d.partNumber || null,
              description: d.description || null,
              unitCost: d.cost ?? 0,
              sellPrice: d.unitPrice ?? 0,
              quantity: d.quantity ?? 0,
              category: d.category || null,
              barcode: d.barcode || null,
            },
          })
          createdIds.push(created.id)
          importedCount++
        }
      }

      // Record any row errors
      if (invalidRows.length > 0) {
        await tx.importRowError.createMany({
          data: invalidRows.map((e) => ({
            organizationId,
            batchId: batch.id,
            rowNumber: e.rowNumber,
            rowData: e.data as any,
            error: e.errors.join(', '),
          })),
        })
      }

      // Update batch state
      await tx.importBatch.update({
        where: { id: batch.id },
        data: {
          status: 'completed',
          importedRows: importedCount,
          failedRows: invalidRows.length,
          columnMapping,
          metadata: {
            ...metadata,
            createdIds,
          },
        },
      })

      await logAudit(
        { userId, organizationId },
        {
          action: 'import.batch.execute',
          message: `Executed import batch: ${importedCount} imported, ${invalidRows.length} failed`,
          metadata: {
            batchId: batch.id,
            entityType: batch.entityType,
            importedCount,
            failedCount: invalidRows.length,
          },
        }
      )

      revalidatePath('/customers')
      revalidatePath('/vehicles')
      revalidatePath('/inventory')
      revalidatePath('/settings/data')

      return {
        dryRun: false,
        totalRows: rows.length,
        importedCount,
        failedCount: invalidRows.length,
      }
    })
  })
}

/**
 * Reverses an imported batch by deleting the created records.
 */
export async function undoImportBatch(batchId: string) {
  return withAuth(async ({ organizationId, userId }) => {
    return withTenant(organizationId, async (tx) => {
      const batch = await tx.importBatch.findFirst({
        where: { id: batchId, organizationId },
      })

      if (!batch) {
        throw new Error('Import batch not found.')
      }

      if (batch.status === 'undone') {
        throw new Error('This import batch has already been undone.')
      }

      const metadata = (batch.metadata ?? {}) as { createdIds?: string[] }
      const ids = metadata.createdIds ?? []

      if (ids.length > 0) {
        if (batch.entityType === 'customers') {
          await tx.customer.deleteMany({
            where: { id: { in: ids }, organizationId },
          })
        } else if (batch.entityType === 'vehicles') {
          await tx.vehicle.deleteMany({
            where: { id: { in: ids }, organizationId },
          })
        } else if (batch.entityType === 'inventory') {
          await tx.inventoryPart.deleteMany({
            where: { id: { in: ids }, organizationId },
          })
        }
      }

      await tx.importBatch.update({
        where: { id: batch.id },
        data: { status: 'undone' },
      })

      await logAudit(
        { userId, organizationId },
        {
          action: 'import.batch.undo',
          message: `Rolled back import batch ${batch.id}: removed ${ids.length} records`,
          metadata: { batchId: batch.id, removedCount: ids.length },
        }
      )

      revalidatePath('/customers')
      revalidatePath('/vehicles')
      revalidatePath('/inventory')
      revalidatePath('/settings/data')

      return { success: true, removedCount: ids.length }
    })
  })
}

/**
 * Lists import batches for the workshop.
 */
export async function listImportBatches() {
  return withAuth(async ({ organizationId }) => {
    return withTenant(organizationId, async (tx) => {
      return tx.importBatch.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: {
          _count: { select: { errors: true } },
        },
      })
    })
  })
}
