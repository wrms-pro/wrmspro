'use server'

import { db } from '@/lib/db'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { createServiceSchema, updateServiceSchema } from '../Schema/serviceSchema'
import { revalidatePath } from 'next/cache'
import { onInventoryChanged } from '@/features/inventory/Lib/onInventoryChanged'
import { randomUUID } from 'crypto'
import { toSafeDate } from '@/lib/invoice-utils'
import { serviceDateOrderBy } from '@/lib/date-sort'
import { notificationBus } from '@/lib/notification-bus'
import { statusColumns, stageOf } from '@/features/work-order-statuses/Lib/stages'
import { assertTransition } from '@/lib/work-order-status'
import { AppError } from '@/lib/errors'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { reconcileInventoryForParts } from '@/features/inventory/Lib/reconcileStock'
import { logger } from '@/lib/logger'
import { retotalServiceRecord } from '../Lib/retotalServiceRecord'
import { deleteStoredFile } from '@/lib/storage'
import { issueInvoiceNumber } from '@/lib/document-numbers'
import { columnFromMoney, type MoneyColumnInput, moneyFromColumn } from '@/lib/money-prisma'
import { alertJobActivity, statusActivity } from '@/features/notifications/Lib/jobActivityAlerts'
import { requireActiveSubscription } from '@/lib/features'
import { normalizeWarranty, computeWarrantyExpiration } from '@/lib/warranty'
import { DocumentLockedError, isDocumentLocked } from '@/lib/document-lock'
import { lockInvoiceIfPaidInFull } from '@/lib/document-lock.server'
import { CORE_SERVICE_RECORD_SELECT, isSchemaDriftError } from '@/lib/schema-safe-select'

const log = logger.child({ component: 'vehicles/service' })

export async function getServiceRecords(vehicleId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const vehicle = await tx.vehicle.findFirst({
          where: { id: vehicleId, organizationId },
        })
        if (!vehicle) throw new Error('Vehicle not found')

        const records = await tx.serviceRecord.findMany({
          where: { vehicleId },
          select: {
            ...CORE_SERVICE_RECORD_SELECT,
            _count: { select: { partItems: true, laborItems: true } },
            invoice: true,
          },
          orderBy: [{ startDateTime: { sort: 'desc', nulls: 'last' } }, { serviceDate: 'desc' }],
        })

        return records.map((r) =>
          r.invoice
            ? {
                ...r,
                ...r.invoice,
                id: r.id,
                status: r.status,
                createdAt: r.createdAt,
                updatedAt: r.updatedAt,
                serviceRecordId: r.id,
              }
            : r
        )
      }),
    {
      readOnly: true,
      actionName: 'getServiceRecords',
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SERVICES }],
    }
  )
}

export async function getServiceRecordsPaginated(
  vehicleId: string,
  params: {
    page?: number
    pageSize?: number
    search?: string
    type?: string
  }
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

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const where: any = { vehicleId }

        if (params.search) {
          where.OR = [
            { title: { contains: params.search, mode: 'insensitive' } },
            { description: { contains: params.search, mode: 'insensitive' } },
            { diagnosticNotes: { contains: params.search, mode: 'insensitive' } },
            { techName: { contains: params.search, mode: 'insensitive' } },
            { shopName: { contains: params.search, mode: 'insensitive' } },
          ]
        }

        if (params.type && params.type !== 'all') {
          where.type = params.type
        }

        const [records, total] = await Promise.all([
          tx.serviceRecord.findMany({
            where,
            select: {
              ...CORE_SERVICE_RECORD_SELECT,
              _count: { select: { partItems: true, laborItems: true, attachments: true } },
              laborItems: { take: 1, select: { description: true } },
              invoice: true,
            },
            orderBy: [{ startDateTime: { sort: 'desc', nulls: 'last' } }, { serviceDate: 'desc' }],
            skip,
            take: pageSize,
          }),
          tx.serviceRecord.count({ where }),
        ])

        return {
          records: records.map((r) =>
            r.invoice
              ? {
                  ...r,
                  ...r.invoice,
                  id: r.id,
                  status: r.status,
                  createdAt: r.createdAt,
                  updatedAt: r.updatedAt,
                  serviceRecordId: r.id,
                }
              : r
          ),
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
        }
      }),
    {
      readOnly: true,
      actionName: 'getServiceRecordsPaginated',
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SERVICES }],
    }
  )
}

export async function getAllServiceRecords() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const records = await tx.serviceRecord.findMany({
          where: { organizationId },
          select: {
            ...CORE_SERVICE_RECORD_SELECT,
            vehicle: { select: { make: true, model: true, year: true } },
            _count: { select: { partItems: true, laborItems: true } },
            invoice: true,
          },
          orderBy: [{ startDateTime: { sort: 'desc', nulls: 'last' } }, { serviceDate: 'desc' }],
          take: 50,
        })

        return records.map((r) =>
          r.invoice
            ? {
                ...r,
                ...r.invoice,
                id: r.id,
                status: r.status,
                createdAt: r.createdAt,
                updatedAt: r.updatedAt,
                serviceRecordId: r.id,
              }
            : r
        )
      }),
    {
      readOnly: true,
      actionName: 'getAllServiceRecords',
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SERVICES }],
    }
  )
}

export async function getAllServiceRecordsPaginated(params: {
  page?: number
  pageSize?: number
  search?: string
  type?: string
  status?: string
}) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const page = params.page || 1
        const pageSize = params.pageSize || 20
        const skip = (page - 1) * pageSize

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const where: any = { organizationId }

        if (params.search) {
          where.OR = [
            { title: { contains: params.search, mode: 'insensitive' } },
            { invoiceNumber: { contains: params.search, mode: 'insensitive' } },
            { techName: { contains: params.search, mode: 'insensitive' } },
            { vehicle: { make: { contains: params.search, mode: 'insensitive' } } },
            { vehicle: { model: { contains: params.search, mode: 'insensitive' } } },
            { vehicle: { licensePlate: { contains: params.search, mode: 'insensitive' } } },
          ]
        }

        if (params.type && params.type !== 'all') {
          where.type = params.type
        }

        if (params.status && params.status !== 'all') {
          where.status = params.status
        }

        const [records, total] = await Promise.all([
          tx.serviceRecord.findMany({
            where,
            select: {
              ...CORE_SERVICE_RECORD_SELECT,
              vehicle: {
                select: {
                  id: true,
                  make: true,
                  model: true,
                  year: true,
                  licensePlate: true,
                  customer: { select: { id: true, name: true } },
                },
              },
              invoice: true,
            },
            orderBy: [{ startDateTime: { sort: 'desc', nulls: 'last' } }, { serviceDate: 'desc' }],
            skip,
            take: pageSize,
          }),
          tx.serviceRecord.count({ where }),
        ])

        return {
          records: records.map((r) =>
            r.invoice
              ? {
                  ...r,
                  ...r.invoice,
                  id: r.id,
                  status: r.status,
                  createdAt: r.createdAt,
                  updatedAt: r.updatedAt,
                  serviceRecordId: r.id,
                }
              : r
          ),
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
        }
      }),
    {
      readOnly: true,
      actionName: 'getAllServiceRecordsPaginated',
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SERVICES }],
    }
  )
}

export async function getServiceRecord(recordId: string) {
  return withAuth(
    async ({ organizationId }) => {
      const relationSelect = {
        partItems: true,
        laborItems: true,
        attachments: true,
        payments: { orderBy: { date: 'desc' as const } },
        // A tire job is meaningless without knowing which set and which
        // shelf, so it travels with the record rather than being fetched
        // separately by whatever screen happens to need it.
        tireSet: {
          select: {
            id: true,
            reference: true,
            season: true,
            studded: true,
            size: true,
            brand: true,
            quantity: true,
            withRims: true,
            hasTpms: true,
            status: true,
            location: { select: { code: true, warehouse: { select: { name: true } } } },
            measurements: {
              orderBy: { measuredAt: 'desc' as const },
              take: 8,
              // The depth too: the banner grades from the millimetres
              // rather than from the stored word.
              select: { treadDepthMm: true, condition: true },
            },
            treatments: { select: { type: true, status: true } },
          },
        },
        customer: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            address: true,
            company: true,
            telegramChatId: true,
          },
        },
        vehicle: {
          select: {
            id: true,
            make: true,
            model: true,
            year: true,
            vin: true,
            licensePlate: true,
            mileage: true,
            customer: {
              select: {
                id: true,
                name: true,
                email: true,
                phone: true,
                address: true,
                company: true,
                telegramChatId: true,
              },
            },
          },
        },
        invoice: true,
      }

      const mergeInvoice = (
        record: Awaited<
          ReturnType<typeof db.serviceRecord.findFirst<{ include: typeof relationSelect }>>
        > | null
      ) => {
        if (!record) return null
        // If there's an invoice, merge its billing totals into the record so the UI
        // doesn't have to change all of its property lookups immediately. We omit
        // `status` and `id` to ensure the ServiceRecord status ("pending", etc.)
        // remains correct for the job workflow.
        if (record.invoice) {
          const { id, status, createdAt, updatedAt, serviceRecordId, ...invoiceBillingFields } =
            record.invoice
          return { ...record, ...invoiceBillingFields }
        }
        return record
      }

      try {
        const record = await withTenant(organizationId, (tx) =>
          tx.serviceRecord.findFirst({
            where: { id: recordId, organizationId },
            include: relationSelect,
          })
        )
        return mergeInvoice(record)
      } catch (err) {
        if (!isSchemaDriftError(err)) throw err
        // Schema-drift fallback opens a clean transaction without the additive
        // 20261203120000 columns when live RDS has not applied that migration yet.
        const record = await withTenant(organizationId, (tx) =>
          tx.serviceRecord.findFirst({
            where: { id: recordId, organizationId },
            select: {
              ...CORE_SERVICE_RECORD_SELECT,
              ...relationSelect,
            },
          })
        )
        return mergeInvoice(record as Parameters<typeof mergeInvoice>[0])
      }
    },
    {
      readOnly: true,
      actionName: 'getServiceRecord',
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SERVICES }],
    }
  )
}

export async function createServiceRecord(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) => {
      await requireActiveSubscription(organizationId, 'create work orders')
      return withTenant(organizationId, async (tx) => {
        const data = createServiceSchema.parse(input)

        // Two shapes: a vehicle-linked work order, or a counter sale (no vehicle)
        // that must be linked directly to a customer instead.
        let vehicle: {
          id: string
          mileage: number
          customer: { taxExempt: boolean } | null
        } | null = null
        let directCustomer: { id: string; taxExempt: boolean } | null = null
        if (data.vehicleId) {
          vehicle = await tx.vehicle.findFirst({
            where: { id: data.vehicleId, organizationId },
            select: { id: true, mileage: true, customer: { select: { taxExempt: true } } },
          })
          if (!vehicle) throw new Error('Vehicle not found')
        } else {
          if (!data.customerId)
            throw new Error('A customer is required for a sale without a vehicle')
          directCustomer = await tx.customer.findFirst({
            where: { id: data.customerId, organizationId },
            select: { id: true, taxExempt: true },
          })
          if (!directCustomer) throw new Error('Customer not found')
        }

        // Auto-populate shop name and invoice prefix from settings
        const [settings, org] = await Promise.all([
          tx.appSetting.findMany({
            where: {
              organizationId,
              key: {
                in: [
                  'workshop.invoicePrefix',
                  'workshop.invoiceStartNumber',
                  'workshop.taxInclusive',
                ],
              },
            },
          }),
          db.organization.findUnique({
            where: { id: organizationId },
            select: { name: true },
          }),
        ])
        const settingsMap: Record<string, string> = {}
        for (const s of settings) settingsMap[s.key] = s.value

        const shopName = data.shopName || org?.name || undefined
        const invoiceNumber = await issueInvoiceNumber(organizationId, settingsMap)

        // If the caller didn't pass taxInclusive, inherit the org's current setting.
        // Existing callers (vehicle-detail-client, ServiceForm) don't send the field,
        // so they pick up the workshop default; explicit values are respected.
        const inputObj = (input ?? {}) as Record<string, unknown>
        const taxInclusive =
          'taxInclusive' in inputObj
            ? data.taxInclusive
            : settingsMap['workshop.taxInclusive'] === 'true'

        // Tax-exempt customer: force taxRate to 0 (overrides whatever the caller sent).
        if (vehicle?.customer?.taxExempt || directCustomer?.taxExempt) {
          data.taxRate = 0
          data.taxAmount = 0
        }

        // The number is issued above, by the one function that issues them.
        // Clear the start number once it has been used, so it stops overriding
        // future increments.
        const startNumber = parseInt(settingsMap['workshop.invoiceStartNumber'] || '0', 10)
        if (startNumber && invoiceNumber.endsWith(String(startNumber))) {
          await tx.appSetting.updateMany({
            where: { organizationId, key: 'workshop.invoiceStartNumber' },
            data: { value: '' },
          })
        }

        const {
          partItems,
          laborItems,
          attachments,
          serviceDate,
          invoiceDate,
          invoiceDueDate,
          warrantyStatus,
          warrantyMonths,
          warrantyMileage,
          warrantyNotes,
          warrantyExpiresAt,
          ...recordData
        } = data

        const safeServiceDate = toSafeDate(serviceDate) ?? new Date()
        const normWarranty = normalizeWarranty({
          warrantyStatus,
          warrantyMonths,
          warrantyMileage,
          warrantyNotes,
          warrantyExpiresAt:
            warrantyExpiresAt ??
            (warrantyMonths ? computeWarrantyExpiration(safeServiceDate, warrantyMonths) : null),
        })

        const record = await withTenant(organizationId, async (tx) => {
          const created = await tx.serviceRecord.create({
            data: {
              ...recordData,
              organizationId,
              // Only vehicle-less records link a customer directly; vehicle-linked
              // records always resolve their customer through the vehicle.
              customerId: data.vehicleId ? null : data.customerId,
              taxInclusive,
              shopName,
              invoiceNumber,
              serviceDate: safeServiceDate,
              invoiceDate: toSafeDate(invoiceDate) ?? safeServiceDate,
              invoiceDueDate: toSafeDate(invoiceDueDate),
              warrantyStatus: normWarranty.warrantyStatus,
              warrantyMonths: normWarranty.warrantyMonths,
              warrantyMileage: normWarranty.warrantyMileage,
              warrantyNotes: normWarranty.warrantyNotes,
              warrantyExpiresAt: normWarranty.warrantyExpiresAt,
            },
          })

          if (partItems && partItems.length > 0) {
            // Enrich parts with unitCost from inventory (stock movement is handled
            // by reconcileInventoryForParts below).
            //
            // One query for all of them, not one per line. This used to call
            // findFirst inside the loop, so a job with twenty inventory-linked
            // parts cost twenty round trips inside the transaction -- unnoticeable
            // on a demo database, and worse every day a workshop uses the product.
            //
            // Still scoped by organizationId: a part id from another workshop
            // must not resolve, and dropping that in the rewrite would turn a
            // performance fix into a tenancy leak.
            const linkedIds = [
              ...new Set(
                partItems.map((p) => p.inventoryPartId).filter((id): id is string => !!id)
              ),
            ]
            const costByPartId = new Map(
              linkedIds.length > 0
                ? (
                    await tx.inventoryPart.findMany({
                      where: { id: { in: linkedIds }, organizationId },
                      select: { id: true, unitCost: true },
                    })
                  ).map((row) => [row.id, row.unitCost])
                : []
            )

            const enrichedParts = []
            for (const p of partItems) {
              let resolvedUnitCost: MoneyColumnInput = p.unitCost ?? 0
              if (p.inventoryPartId) {
                // Absent means the id did not belong to this workshop, or the
                // part is gone. Either way the caller's own cost stands, which is
                // what the per-row lookup did.
                const known = costByPartId.get(p.inventoryPartId)
                if (known !== undefined && known !== null) {
                  resolvedUnitCost = columnFromMoney(moneyFromColumn(known))
                }
              }
              enrichedParts.push({
                partNumber: p.partNumber,
                name: p.name,
                quantity: p.quantity,
                unit: p.unit ?? null,
                unitPrice: p.unitPrice,
                total: p.total,
                unitCost: resolvedUnitCost,
                markupPercent: p.markupPercent ?? 0,
                inventoryPartId: p.inventoryPartId || null,
                serviceRecordId: created.id,
              })
            }

            await tx.servicePart.createMany({ data: enrichedParts })

            // Deduct stock for inventory-linked parts (delta from an empty set).
            await reconcileInventoryForParts(tx, organizationId, [], partItems, {
              reason: 'service_record',
              userId,
              serviceRecordId: created.id,
              serviceRecordLabel: created.invoiceNumber || created.title,
            })
          }

          if (laborItems && laborItems.length > 0) {
            await tx.serviceLabor.createMany({
              data: laborItems.map((l) => ({
                ...l,
                serviceRecordId: created.id,
              })),
            })
          }

          if (attachments && attachments.length > 0) {
            await tx.serviceAttachment.createMany({
              data: attachments.map((a) => ({
                ...a,
                serviceRecordId: created.id,
              })),
            })
          }

          // Recompute from the lines just written rather than trusting the totals
          // the browser sent alongside them. serviceSchema accepts subtotal,
          // taxAmount, discountAmount and totalAmount from the client, and this
          // path stored them as given -- so an invoice's total did not have to
          // agree with the parts and labour beneath it. Quotes were fixed in
          // Phase 1 and invoices were not, which is the same bug in the record
          // that actually gets charged.
          await retotalServiceRecord(created.id, organizationId, tx)

          return created
        })

        // Revalidate inventory if any parts were sourced from inventory
        const hasInventoryParts = partItems?.some((p) => p.inventoryPartId)
        if (hasInventoryParts) {
          await onInventoryChanged(organizationId)
        }

        // Update vehicle mileage if service mileage is higher, and reset maintenance dismissed
        if (vehicle) {
          const vehicleUpdate: {
            mileage?: number
            maintenanceDismissed: boolean
            maintenanceDismissedAt: null
          } = {
            maintenanceDismissed: false,
            maintenanceDismissedAt: null,
          }
          if (data.mileage && data.mileage > vehicle.mileage) {
            vehicleUpdate.mileage = data.mileage
          }
          await tx.vehicle.update({
            where: { id: vehicle.id },
            data: vehicleUpdate,
          })
        }

        revalidatePath('/')
        if (data.vehicleId) revalidatePath(`/vehicles/${data.vehicleId}`)
        revalidatePath('/services')
        return record
      })
    },
    {
      requireSubscription: true,
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) => ({
        action: 'service.create',
        entity: 'ServiceRecord',
        entityId: result.id,
        details: { key: 'service_create', params: { ref: result.invoiceNumber || result.id } },
        metadata: { serviceRecordId: result.id, vehicleId: result.vehicleId },
      }),
    }
  )
}

export async function updateServiceRecord(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const data = updateServiceSchema.parse(input)
        const existing = await tx.serviceRecord.findFirst({
          where: { id: data.id, organizationId },
          include: {
            attachments: { select: { fileUrl: true, category: true } },
            vehicle: {
              select: {
                id: true,
                mileage: true,
                make: true,
                model: true,
                year: true,
                licensePlate: true,
              },
            },
          },
        })
        if (!existing) throw new Error('Service record not found')

        if (isDocumentLocked(existing)) {
          const sameDate = (a: unknown, b: Date | null) => {
            if (a === undefined) return true
            const normalizedInput = a instanceof Date ? a.toISOString() : (a as string | null)
            const parsed = toSafeDate(normalizedInput)
            if (parsed === undefined) return true
            if (parsed === null && b === null) return true
            if (!parsed || !b) return false
            return parsed.getTime() === b.getTime()
          }
          const financialModified =
            data.partItems !== undefined ||
            data.laborItems !== undefined ||
            (data.cost !== undefined &&
              !moneyFromColumn(data.cost).equals(moneyFromColumn(existing.cost))) ||
            (data.taxRate !== undefined &&
              !moneyFromColumn(data.taxRate).equals(moneyFromColumn(existing.taxRate))) ||
            (data.taxInclusive !== undefined && data.taxInclusive !== existing.taxInclusive) ||
            (data.discountType !== undefined && data.discountType !== existing.discountType) ||
            (data.discountValue !== undefined &&
              !moneyFromColumn(data.discountValue).equals(
                moneyFromColumn(existing.discountValue)
              )) ||
            (data.invoiceNumber !== undefined &&
              (data.invoiceNumber || null) !== (existing.invoiceNumber || null)) ||
            !sameDate(data.invoiceDate, existing.invoiceDate) ||
            !sameDate(data.invoiceDueDate, existing.invoiceDueDate) ||
            !sameDate(data.serviceDate, existing.serviceDate)

          if (financialModified) {
            throw new DocumentLockedError(
              existing.invoiceNumber ? `Invoice ${existing.invoiceNumber}` : 'Invoice',
              'This invoice is paid in full and locked. Only notes and status can be updated; unlock it as an owner or admin to edit financial items.'
            )
          }
        }

        const {
          id,
          partItems,
          laborItems,
          attachments,
          customerId: _cid,
          serviceDate: _sd,
          invoiceDate: _id,
          invoiceDueDate: _idd,
          warrantyStatus: _ws,
          warrantyMonths: _wm,
          warrantyMileage: _wmil,
          warrantyNotes: _wn,
          warrantyExpiresAt: _wexp,
          ...recordData
        } = data

        const hasWarrantyUpdate =
          data.warrantyStatus !== undefined ||
          data.warrantyMonths !== undefined ||
          data.warrantyMileage !== undefined ||
          data.warrantyNotes !== undefined ||
          data.warrantyExpiresAt !== undefined

        let normUpdateWarranty:
          | {
              warrantyStatus: string | null
              warrantyMonths: number | null
              warrantyMileage: number | null
              warrantyNotes: string | null
              warrantyExpiresAt: Date | null
            }
          | undefined = undefined

        if (hasWarrantyUpdate) {
          const effectiveDate = toSafeDate(data.serviceDate) ?? existing.serviceDate
          const normalized = normalizeWarranty({
            warrantyStatus:
              data.warrantyStatus !== undefined ? data.warrantyStatus : existing.warrantyStatus,
            warrantyMonths:
              data.warrantyMonths !== undefined ? data.warrantyMonths : existing.warrantyMonths,
            warrantyMileage:
              data.warrantyMileage !== undefined ? data.warrantyMileage : existing.warrantyMileage,
            warrantyNotes:
              data.warrantyNotes !== undefined ? data.warrantyNotes : existing.warrantyNotes,
          })
          const expires =
            normalized.warrantyStatus === 'included' && normalized.warrantyMonths
              ? data.warrantyExpiresAt instanceof Date
                ? data.warrantyExpiresAt
                : (toSafeDate(data.warrantyExpiresAt) ??
                  computeWarrantyExpiration(effectiveDate, normalized.warrantyMonths))
              : null

          normUpdateWarranty = {
            ...normalized,
            warrantyExpiresAt: expires,
          }
        }

        // A null vehicleId from the client means "no vehicle" (counter sale) —
        // treat it as no-change rather than detaching an existing vehicle.
        if (recordData.vehicleId == null) {
          delete recordData.vehicleId
        } else if (recordData.vehicleId !== existing.vehicleId) {
          // Moving the record to another vehicle: it must belong to this org, and
          // the record's customer then follows the vehicle again.
          const targetVehicle = await tx.vehicle.findFirst({
            where: { id: recordData.vehicleId, organizationId },
            select: { id: true },
          })
          if (!targetVehicle) throw new Error('Vehicle not found')
        }

        // Determine which categories are being replaced and which files were removed
        let removedFileUrls: string[] = []
        let categoriesToReplace: string[] = []
        if (attachments !== undefined) {
          categoriesToReplace = [...new Set(attachments.map((a) => a.category || 'diagnostic'))]
          const existingInCategories = existing.attachments.filter((a) =>
            categoriesToReplace.includes(a.category)
          )
          const newFileUrls = new Set(attachments.map((a) => a.fileUrl))
          removedFileUrls = existingInCategories
            .map((a) => a.fileUrl)
            .filter((url) => !newFileUrls.has(url))
        }

        const record = await withTenant(organizationId, async (tx) => {
          const updated = await tx.serviceRecord.update({
            where: { id },
            data: {
              ...recordData,
              // Attaching a vehicle to a counter sale: the direct customer link is
              // cleared so the invoice follows the vehicle's customer again.
              customerId:
                recordData.vehicleId &&
                recordData.vehicleId !== existing.vehicleId &&
                existing.customerId
                  ? null
                  : undefined,
              description:
                recordData.description !== undefined ? recordData.description || null : undefined,
              techName: recordData.techName !== undefined ? recordData.techName || null : undefined,
              diagnosticNotes:
                recordData.diagnosticNotes !== undefined
                  ? recordData.diagnosticNotes || null
                  : undefined,
              invoiceNotes:
                recordData.invoiceNotes !== undefined ? recordData.invoiceNotes || null : undefined,
              invoiceNumber:
                recordData.invoiceNumber !== undefined
                  ? recordData.invoiceNumber || null
                  : undefined,
              mileage: recordData.mileage !== undefined ? (recordData.mileage ?? null) : undefined,
              serviceDate: toSafeDate(data.serviceDate),
              invoiceDate: toSafeDate(data.invoiceDate),
              invoiceDueDate: toSafeDate(data.invoiceDueDate),
              warrantyStatus:
                normUpdateWarranty !== undefined ? normUpdateWarranty.warrantyStatus : undefined,
              warrantyMonths:
                normUpdateWarranty !== undefined ? normUpdateWarranty.warrantyMonths : undefined,
              warrantyMileage:
                normUpdateWarranty !== undefined ? normUpdateWarranty.warrantyMileage : undefined,
              warrantyNotes:
                normUpdateWarranty !== undefined ? normUpdateWarranty.warrantyNotes : undefined,
              warrantyExpiresAt:
                normUpdateWarranty !== undefined ? normUpdateWarranty.warrantyExpiresAt : undefined,
            },
          })

          // Also sync billing settings into the Invoice row if it exists
          // (the fields still live on ServiceRecord for legacy UI compatibility for now)
          await tx.invoice.updateMany({
            where: { serviceRecordId: id },
            data: {
              taxRate: recordData.taxRate !== undefined ? recordData.taxRate : undefined,
              taxInclusive:
                recordData.taxInclusive !== undefined ? recordData.taxInclusive : undefined,
              discountType:
                recordData.discountType !== undefined ? recordData.discountType : undefined,
              discountValue:
                recordData.discountValue !== undefined ? recordData.discountValue : undefined,
              invoiceNumber:
                recordData.invoiceNumber !== undefined
                  ? recordData.invoiceNumber || null
                  : undefined,
              invoiceDate: toSafeDate(data.invoiceDate),
              invoiceDueDate: toSafeDate(data.invoiceDueDate),
              warrantyStatus:
                normUpdateWarranty !== undefined ? normUpdateWarranty.warrantyStatus : undefined,
              warrantyMonths:
                normUpdateWarranty !== undefined ? normUpdateWarranty.warrantyMonths : undefined,
              warrantyMileage:
                normUpdateWarranty !== undefined ? normUpdateWarranty.warrantyMileage : undefined,
              warrantyNotes:
                normUpdateWarranty !== undefined ? normUpdateWarranty.warrantyNotes : undefined,
              warrantyExpiresAt:
                normUpdateWarranty !== undefined ? normUpdateWarranty.warrantyExpiresAt : undefined,
            },
          })

          // Replace parts if provided
          if (partItems !== undefined) {
            // Snapshot the parts being replaced BEFORE deleting them, so inventory
            // can be reconciled by the delta between the old and new linked parts
            // (this is what keeps stock correct when parts are added, edited,
            // reduced or removed on an existing work order).
            const previousParts = await tx.servicePart.findMany({
              where: { serviceRecordId: id },
              select: { inventoryPartId: true, quantity: true },
            })

            await tx.servicePart.deleteMany({ where: { serviceRecordId: id } })
            if (partItems.length > 0) {
              await tx.servicePart.createMany({
                data: partItems.map((p) => ({
                  partNumber: p.partNumber,
                  name: p.name,
                  quantity: p.quantity,
                  unit: p.unit ?? null,
                  unitPrice: p.unitPrice,
                  total: p.total,
                  unitCost: p.unitCost ?? 0,
                  markupPercent: p.markupPercent ?? 0,
                  inventoryPartId: p.inventoryPartId || null,
                  serviceRecordId: id,
                })),
              })
            }

            await reconcileInventoryForParts(tx, organizationId, previousParts, partItems, {
              reason: 'service_record',
              userId,
              serviceRecordId: id,
              serviceRecordLabel: existing.invoiceNumber || existing.title,
            })
          }

          // Replace labor if provided
          if (laborItems !== undefined) {
            await tx.serviceLabor.deleteMany({ where: { serviceRecordId: id } })
            if (laborItems.length > 0) {
              await tx.serviceLabor.createMany({
                data: laborItems.map((l) => ({
                  ...l,
                  serviceRecordId: id,
                })),
              })
            }
          }

          // Replace attachments if provided (only for the categories included in the payload)
          if (attachments !== undefined) {
            if (categoriesToReplace.length > 0) {
              await tx.serviceAttachment.deleteMany({
                where: { serviceRecordId: id, category: { in: categoriesToReplace } },
              })
            }
            if (attachments.length > 0) {
              await tx.serviceAttachment.createMany({
                data: attachments.map((a) => ({
                  ...a,
                  serviceRecordId: id,
                })),
              })
            }
          }

          // As in create: recompute from the stored lines, so the total cannot
          // disagree with them.
          await retotalServiceRecord(id, organizationId, tx)

          return updated
        })

        // Update vehicle mileage if this is the latest service record and mileage is higher
        if (
          existing.vehicle &&
          recordData.mileage &&
          recordData.mileage > existing.vehicle.mileage
        ) {
          const latestRecord = await tx.serviceRecord.findFirst({
            where: { vehicleId: existing.vehicle.id },
            orderBy: [{ startDateTime: { sort: 'desc', nulls: 'last' } }, { serviceDate: 'desc' }],
            select: { id: true },
          })
          if (latestRecord?.id === id) {
            await tx.vehicle.update({
              where: { id: existing.vehicle.id },
              data: { mileage: recordData.mileage },
            })
          }
        }

        // Delete removed attachment files from disk (after successful DB transaction)
        for (const fileUrl of removedFileUrls) {
          try {
            await deleteStoredFile(fileUrl)
          } catch (err) {
            log.warn('Could not delete replaced file', { file: fileUrl, err })
          }
        }

        // Job activity alerts (Settings -> Alerts), each only if switched on.
        const activity = statusActivity(existing.status, record.status)
        if (activity) await alertJobActivity(organizationId, activity, record)
        if (record.technicianId !== existing.technicianId) {
          await alertJobActivity(
            organizationId,
            'technicianChanged',
            record,
            record.techName ?? undefined
          )
        }

        // Notify workboard if status changed
        if (record.status !== existing.status) {
          notificationBus.emit('workboard', {
            type: 'job_status_changed',
            organizationId,
            serviceRecordId: id,
            status: record.status,
            serviceRecord: {
              id: existing.id,
              title: record.title || existing.title,
              status: record.status,
              vehicle: existing.vehicle,
            },
          })
        }

        revalidatePath('/')
        if (existing.vehicleId) {
          revalidatePath(`/vehicles/${existing.vehicleId}`)
          revalidatePath(`/vehicles/${existing.vehicleId}/service/${id}`)
        } else {
          revalidatePath(`/sales/${id}`)
        }
        revalidatePath('/services')
        // Parts may have been added, changed or removed on this record.
        await onInventoryChanged(organizationId)
        return record
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) => ({
        action: 'service.update',
        entity: 'ServiceRecord',
        entityId: result.id,
        details: { key: 'service_update', params: { ref: result.invoiceNumber || result.id } },
        metadata: { serviceRecordId: result.id },
      }),
    }
  )
}

export async function updateServiceStatus(
  recordId: string,
  status: string,
  customStatusId?: string | null
) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const record = await tx.serviceRecord.findFirst({
          where: { id: recordId, organizationId },
          include: {
            vehicle: {
              select: { id: true, make: true, model: true, year: true, licensePlate: true },
            },
          },
        })
        if (!record) throw new Error('Record not found')

        // This action previously wrote whatever string it was handed, so any
        // value could become a status and any status could jump to any other --
        // pending straight to completed, with an invoice raised against a job
        // nobody had started.
        assertTransition(record.status, status)

        let customStatusObj = null
        if (customStatusId) {
          customStatusObj = await tx.workOrderStatus.findFirst({
            where: { id: customStatusId, organizationId, archivedAt: null },
          })
          if (!customStatusObj) {
            throw new Error('Custom status not found')
          }
          if (customStatusObj.stage !== stageOf(status)) {
            throw new Error(
              `Status "${customStatusObj.name}" belongs to stage "${customStatusObj.stage}", not "${stageOf(status)}"`
            )
          }
          if (customStatusObj.stage === 'completed' && stageOf(record.status) === 'pending') {
            throw new AppError(
              'CONFLICT',
              `A job in stage "pending" cannot move to a completed status directly.`
            )
          }
        }

        const updateData = statusColumns(status, customStatusObj)

        await tx.serviceRecord.update({
          where: { id: recordId },
          data: updateData,
        })

        const activity = statusActivity(record.status, status)
        if (activity) await alertJobActivity(organizationId, activity, record)

        notificationBus.emit('workboard', {
          type: 'job_status_changed',
          organizationId,
          serviceRecordId: recordId,
          status,
          serviceRecord: {
            id: record.id,
            title: record.title,
            status,
            vehicle: record.vehicle,
          },
        })

        revalidatePath('/')
        revalidatePath('/work-orders')
        revalidatePath('/services')
        if (record.vehicleId) revalidatePath(`/vehicles/${record.vehicleId}`)
        else revalidatePath(`/sales/${recordId}`)
        return { success: true, recordId, status }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) => ({
        action: 'service.status',
        entity: 'ServiceRecord',
        entityId: result.recordId,
        // ICU select selectors cannot contain a hyphen, and the stored
        // statuses do: in-progress, waiting-parts.
        details: {
          key: 'service_status',
          params: { status: result.status.replaceAll('-', '_') },
        },
        metadata: { serviceRecordId: result.recordId, status: result.status },
      }),
    }
  )
}

export async function toggleManuallyPaid(recordId: string) {
  return withAuth(
    async ({ organizationId, userId }) =>
      withTenant(organizationId, async (tx) => {
        const record = await tx.serviceRecord.findFirst({
          where: { id: recordId, organizationId },
        })
        if (!record) throw new Error('Record not found')

        const nextPaid = !record.manuallyPaid
        await tx.serviceRecord.update({
          where: { id: recordId },
          data: { manuallyPaid: nextPaid },
        })

        if (nextPaid) {
          await lockInvoiceIfPaidInFull(tx, recordId, organizationId, userId)
        }

        revalidatePath('/')
        revalidatePath('/services')
        if (record.vehicleId) {
          revalidatePath(`/vehicles/${record.vehicleId}`)
          revalidatePath(`/vehicles/${record.vehicleId}/service/${recordId}`)
        } else {
          revalidatePath(`/sales/${recordId}`)
        }
        return {
          success: true,
          manuallyPaid: !record.manuallyPaid,
          recordId,
          reference: record.invoiceNumber || recordId,
        }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
      // Settling an invoice by hand records no Payment row, so without this
      // there is nothing anywhere saying who decided it was paid. The label
      // reuses service_update because details keys are translated into twelve
      // locales; the fact itself is in metadata, which is not.
      audit: ({ result }) => ({
        action: 'service.update',
        entity: 'ServiceRecord',
        entityId: result.recordId,
        details: { key: 'service_update', params: { ref: result.reference } },
        metadata: { serviceRecordId: result.recordId, manuallyPaid: result.manuallyPaid },
      }),
    }
  )
}

export async function getWorkOrders(params: {
  page?: number
  pageSize?: number
  search?: string
  status?: string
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
        const where: any = { organizationId }

        if (params.status === 'active') {
          where.status = { not: 'completed' }
        } else if (params.status && params.status !== 'all') {
          where.status = params.status
        }

        if (params.search) {
          where.OR = [
            { title: { contains: params.search, mode: 'insensitive' } },
            { invoiceNumber: { contains: params.search, mode: 'insensitive' } },
            { techName: { contains: params.search, mode: 'insensitive' } },
            { vehicle: { licensePlate: { contains: params.search, mode: 'insensitive' } } },
            { vehicle: { customer: { name: { contains: params.search, mode: 'insensitive' } } } },
            { customer: { name: { contains: params.search, mode: 'insensitive' } } },
          ]
        }

        const [records, total, statusCounts] = await Promise.all([
          tx.serviceRecord.findMany({
            where,
            select: {
              ...CORE_SERVICE_RECORD_SELECT,
              customer: { select: { id: true, name: true, email: true, phone: true } },
              vehicle: {
                select: {
                  id: true,
                  make: true,
                  model: true,
                  year: true,
                  licensePlate: true,
                  customer: { select: { id: true, name: true, email: true, phone: true } },
                },
              },
            },
            orderBy: (() => {
              const dir = params.sortOrder || 'desc'
              switch (params.sortBy) {
                case 'invoiceNumber':
                  return { invoiceNumber: dir }
                case 'title':
                  return { title: dir }
                case 'status':
                  return { status: dir }
                case 'techName':
                  return { techName: dir }
                case 'totalAmount':
                  return { totalAmount: dir }
                // Column shows "year make model"; sort make, model, year so
                // identical models group together
                case 'vehicle':
                  return [
                    { vehicle: { make: dir } },
                    { vehicle: { model: dir } },
                    { vehicle: { year: dir } },
                  ]
                case 'customer':
                  return { vehicle: { customer: { name: dir } } }
                case 'serviceDate':
                default:
                  return serviceDateOrderBy(dir)
              }
            })(),
            skip,
            take: pageSize,
          }),
          tx.serviceRecord.count({ where }),
          tx.serviceRecord.groupBy({
            by: ['status'],
            where: { organizationId },
            _count: true,
          }),
        ])

        const counts: Record<string, number> = {}
        for (const g of statusCounts) {
          counts[g.status] = g._count
        }

        return {
          records,
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
          statusCounts: counts,
        }
      }),
    {
      readOnly: true,
      actionName: 'getWorkOrders',
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.WORK_ORDERS },
      ],
    }
  )
}

export async function deleteServiceRecord(recordId: string) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const record = await tx.serviceRecord.findFirst({
          where: { id: recordId, organizationId },
          include: { attachments: true },
        })
        if (!record) throw new Error('Record not found')
        if (isDocumentLocked(record)) {
          throw new DocumentLockedError(
            record.invoiceNumber ? `Invoice ${record.invoiceNumber}` : 'Invoice',
            'This invoice is paid in full and locked. Unlock it as an owner or admin to delete it.'
          )
        }

        for (const attachment of record.attachments) {
          try {
            await deleteStoredFile(attachment.fileUrl)
          } catch (err) {
            log.warn('Could not delete file for removed service record', {
              file: attachment.fileUrl,
              err,
            })
          }
        }

        // Restock any inventory-linked parts, then delete the record (its parts
        // cascade-delete). Both happen in one transaction so stock is only
        // returned if the delete actually commits.
        await withTenant(organizationId, async (tx) => {
          const parts = await tx.servicePart.findMany({
            where: { serviceRecordId: recordId },
            select: { inventoryPartId: true, quantity: true },
          })
          await reconcileInventoryForParts(tx, organizationId, parts, [], {
            reason: 'service_record_deleted',
            userId,
            // Deliberately no serviceRecordId: the record is deleted in this same
            // transaction, so the FK would immediately null out. The label is what
            // preserves "this stock came back from job X".
            serviceRecordLabel: record.invoiceNumber || record.title,
          })
          await tx.serviceRecord.delete({ where: { id: recordId } })
        })

        revalidatePath('/')
        if (record.vehicleId) revalidatePath(`/vehicles/${record.vehicleId}`)
        revalidatePath('/services')
        // Deleting the record restocked its linked parts.
        await onInventoryChanged(organizationId)
        return { recordId }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.DELETE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) => ({
        action: 'service.delete',
        entity: 'ServiceRecord',
        entityId: result.recordId,
        details: { key: 'service_delete', params: { ref: result.recordId } },
        metadata: { serviceRecordId: result.recordId },
      }),
    }
  )
}

export async function deleteServiceAttachment(attachmentId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const attachment = await tx.serviceAttachment.findFirst({
          where: { id: attachmentId, serviceRecord: { organizationId } },
          include: { serviceRecord: { select: { vehicleId: true, id: true } } },
        })
        if (!attachment) throw new Error('Attachment not found')

        try {
          await deleteStoredFile(attachment.fileUrl)
        } catch (err) {
          log.warn('Could not delete removed attachment', { file: attachment.fileUrl, err })
        }

        await tx.serviceAttachment.delete({ where: { id: attachmentId } })

        const { vehicleId, id: serviceId } = attachment.serviceRecord
        revalidatePath(
          vehicleId ? `/vehicles/${vehicleId}/service/${serviceId}` : `/sales/${serviceId}`
        )
        return { deleted: true }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
    }
  )
}

export async function generatePublicLink(serviceRecordId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const record = await tx.serviceRecord.findFirst({
          where: { id: serviceRecordId, organizationId },
        })
        if (!record) throw new Error('Record not found')

        const token = randomUUID()
        await tx.serviceRecord.update({
          where: { id: serviceRecordId },
          data: { publicToken: token, sharedAt: new Date() },
        })

        revalidatePath(
          record.vehicleId
            ? `/vehicles/${record.vehicleId}/service/${serviceRecordId}`
            : `/sales/${serviceRecordId}`
        )
        return {
          token,
          organizationId,
          recordId: serviceRecordId,
          reference: record.invoiceNumber || serviceRecordId,
        }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
      // This mints a URL that shows the invoice -- customer, address, line
      // items -- to anyone holding it. Who published it, and when, is worth
      // knowing.
      audit: ({ result }) => ({
        action: 'service.update',
        entity: 'ServiceRecord',
        entityId: result.recordId,
        details: { key: 'service_update', params: { ref: result.reference } },
        metadata: { serviceRecordId: result.recordId, publicLink: 'generated' },
      }),
    }
  )
}

export async function revokePublicLink(serviceRecordId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const record = await tx.serviceRecord.findFirst({
          where: { id: serviceRecordId, organizationId },
        })
        if (!record) throw new Error('Record not found')

        await tx.serviceRecord.update({
          where: { id: serviceRecordId },
          data: { publicToken: null, sharedAt: null, viewCount: 0, lastViewedAt: null },
        })

        revalidatePath(`/vehicles/${record.vehicleId}/service/${serviceRecordId}`)
        return {
          revoked: true,
          recordId: serviceRecordId,
          reference: record.invoiceNumber || serviceRecordId,
        }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
      // The other half of generatePublicLink. Revoking also resets the view
      // count, so without a trail there is nothing left saying the link ever
      // existed or who withdrew it.
      audit: ({ result }) => ({
        action: 'service.update',
        entity: 'ServiceRecord',
        entityId: result.recordId,
        details: { key: 'service_update', params: { ref: result.reference } },
        metadata: { serviceRecordId: result.recordId, publicLink: 'revoked' },
      }),
    }
  )
}
