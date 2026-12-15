'use server'

import { db } from '@/lib/db'
import { retotalQuote } from '@/features/quotes/Lib/retotalQuote'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { createQuoteSchema, updateQuoteSchema } from '../Schema/quoteSchema'
import { revalidatePath } from 'next/cache'
import { onInventoryChanged } from '@/features/inventory/Lib/onInventoryChanged'
import { toSafeDate } from '@/lib/invoice-utils'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { reconcileInventoryForParts } from '@/features/inventory/Lib/reconcileStock'
import { copyFile, mkdir } from 'fs/promises'
import path from 'path'
import { logger } from '@/lib/logger'
import { issueInvoiceNumber, issueQuoteNumber } from '@/lib/document-numbers'
import { requireActiveSubscription } from '@/lib/features'
import { normalizeWarranty, computeWarrantyExpiration } from '@/lib/warranty'
import { DocumentLockedError, isDocumentLocked } from '@/lib/document-lock'
import { lockQuoteIfAccepted } from '@/lib/document-lock.server'
import { CORE_QUOTE_SELECT, isSchemaDriftError } from '@/lib/schema-safe-select'

const log = logger.child({ component: 'quotes' })

/**
 * Default valid-until for new quotes: today plus workshop.quoteValidDays
 * (30 when unset). An explicit 0 or negative disables the prefill.
 */
function defaultValidUntil(validDaysSetting: string | undefined): Date | undefined {
  const days = validDaysSetting === undefined ? 30 : Number.parseInt(validDaysSetting, 10)
  if (!Number.isFinite(days) || days <= 0) return undefined
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d
}

export async function getQuotesPaginated(params: {
  page?: number
  pageSize?: number
  search?: string
  status?: string
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const page = params.page || 1
        const pageSize = params.pageSize || 20
        const skip = (page - 1) * pageSize

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const where: any = { organizationId }

        if (params.status && params.status !== 'all') {
          where.status = params.status
        }

        if (params.search) {
          where.OR = [
            { title: { contains: params.search, mode: 'insensitive' } },
            { quoteNumber: { contains: params.search, mode: 'insensitive' } },
            { customer: { name: { contains: params.search, mode: 'insensitive' } } },
          ]
        }

        const [records, total, statusCounts] = await Promise.all([
          tx.quote.findMany({
            where,
            select: {
              ...CORE_QUOTE_SELECT,
              customer: { select: { id: true, name: true } },
              vehicle: {
                select: { id: true, make: true, model: true, year: true, licensePlate: true },
              },
            },
            orderBy: (() => {
              const dir = params.sortOrder || 'desc'
              switch (params.sortBy) {
                case 'quoteNumber':
                  return { quoteNumber: { sort: dir, nulls: 'last' as const } }
                case 'title':
                  return { title: dir }
                case 'customer':
                  return { customer: { name: dir } }
                // Column shows "year make model"; sort make, model, year so
                // identical models group together
                case 'vehicle':
                  return [
                    { vehicle: { make: dir } },
                    { vehicle: { model: dir } },
                    { vehicle: { year: dir } },
                  ]
                case 'status':
                  return { status: dir }
                case 'totalAmount':
                  return { totalAmount: dir }
                case 'createdAt':
                  return { createdAt: dir }
                default:
                  return { createdAt: 'desc' as const }
              }
            })(),
            skip,
            take: pageSize,
          }),
          tx.quote.count({ where }),
          tx.quote.groupBy({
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
      actionName: 'getQuotesPaginated',
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.QUOTES }],
    }
  )
}

export async function getVehicleQuotes(vehicleId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        return tx.quote.findMany({
          where: { vehicleId, organizationId },
          select: {
            id: true,
            quoteNumber: true,
            title: true,
            status: true,
            totalAmount: true,
            createdAt: true,
            validUntil: true,
            customer: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: 'desc' },
        })
      }),
    {
      readOnly: true,
      actionName: 'getVehicleQuotes',
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.QUOTES }],
    }
  )
}

export async function getQuote(quoteId: string) {
  return withAuth(
    async ({ organizationId }) => {
      const relationSelect = {
        partItems: true,
        laborItems: true,
        attachments: true,
        customer: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            address: true,
            company: true,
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
          },
        },
        inspection: {
          select: { id: true },
        },
      }
      try {
        return await withTenant(organizationId, (tx) =>
          tx.quote.findFirst({
            where: { id: quoteId, organizationId },
            include: relationSelect,
          })
        )
      } catch (err) {
        if (!isSchemaDriftError(err)) throw err
        return withTenant(organizationId, (tx) =>
          tx.quote.findFirst({
            where: { id: quoteId, organizationId },
            select: {
              ...CORE_QUOTE_SELECT,
              ...relationSelect,
            },
          })
        )
      }
    },
    {
      readOnly: true,
      actionName: 'getQuote',
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.QUOTES }],
    }
  )
}

export async function createQuote(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) => {
      await requireActiveSubscription(organizationId, 'create quotes')
      return withTenant(organizationId, async (tx) => {
        const data = createQuoteSchema.parse(input)

        // Generate quote number
        const settings = await tx.appSetting.findMany({
          where: {
            organizationId,
            key: {
              in: [
                'workshop.quotePrefix',
                'workshop.quoteValidDays',
                'workshop.defaultTaxRate',
                'workshop.taxEnabled',
                'workshop.taxInclusive',
              ],
            },
          },
        })
        const settingsMap: Record<string, string> = {}
        for (const s of settings) settingsMap[s.key] = s.value

        // Apply default tax rate from settings when the caller hasn't set one.
        // All current call sites send taxRate: 0 at creation, so 0 means "unset".
        const taxEnabled = settingsMap['workshop.taxEnabled'] !== 'false'
        let defaultTaxRate = taxEnabled ? Number(settingsMap['workshop.defaultTaxRate']) || 0 : 0
        const taxInclusive = settingsMap['workshop.taxInclusive'] === 'true'

        // Tax-exempt customer: force the rate to 0 regardless of org default.
        if (data.customerId) {
          const customer = await tx.customer.findFirst({
            where: { id: data.customerId, organizationId },
            select: { taxExempt: true },
          })
          if (customer?.taxExempt) {
            defaultTaxRate = 0
            data.taxRate = 0
            data.taxAmount = 0
          }
        }

        // Inside the tenant transaction, so the counter is read on the same
        // connection that writes the quote. Without tx it runs on another one,
        // outside this transaction, where it cannot see what this one has
        // already written.
        const quoteNumber = await issueQuoteNumber(organizationId, settingsMap, tx)

        const { partItems, laborItems, ...quoteData } = data

        const normQuoteWarranty = normalizeWarranty({
          warrantyStatus: quoteData.warrantyStatus,
          warrantyMonths: quoteData.warrantyMonths,
          warrantyMileage: quoteData.warrantyMileage,
          warrantyNotes: quoteData.warrantyNotes,
        })

        const quote = await withTenant(organizationId, async (tx) => {
          const created = await tx.quote.create({
            data: {
              ...quoteData,
              quoteNumber,
              userId,
              organizationId,
              taxRate: quoteData.taxRate > 0 ? quoteData.taxRate : defaultTaxRate,
              taxInclusive,
              validUntil:
                toSafeDate(quoteData.validUntil) ??
                defaultValidUntil(settingsMap['workshop.quoteValidDays']),
              discountType: quoteData.discountType === 'none' ? null : quoteData.discountType,
              warrantyStatus: normQuoteWarranty.warrantyStatus,
              warrantyMonths: normQuoteWarranty.warrantyMonths,
              warrantyMileage: normQuoteWarranty.warrantyMileage,
              warrantyNotes: normQuoteWarranty.warrantyNotes,
            },
          })

          if (partItems && partItems.length > 0) {
            await tx.quotePart.createMany({
              data: partItems.map((p) => ({ ...p, quoteId: created.id })),
            })
          }

          if (laborItems && laborItems.length > 0) {
            await tx.quoteLabor.createMany({
              data: laborItems.map((l) => ({ ...l, quoteId: created.id })),
            })
          }

          // Totals arrive from the browser, and the tax rate applied above may
          // not be the one the browser used. Recompute from what was actually
          // stored so the two cannot disagree.
          return (await retotalQuote(created.id, organizationId, tx)) ?? created
        })

        revalidatePath('/quotes')
        return quote
      })
    },
    {
      requireSubscription: true,
      requiredPermissions: [{ action: PermissionAction.CREATE, subject: PermissionSubject.QUOTES }],
      audit: ({ result }) => ({
        action: 'quote.create',
        entity: 'Quote',
        entityId: result.id,
        details: { key: 'quote_create', params: { ref: result.quoteNumber || result.id } },
        metadata: { quoteId: result.id },
      }),
    }
  )
}

export async function updateQuote(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const data = updateQuoteSchema.parse(input)
        const existing = await tx.quote.findFirst({
          where: { id: data.id, organizationId },
        })
        if (!existing) throw new Error('Quote not found')
        if (isDocumentLocked(existing)) {
          throw new DocumentLockedError(
            existing.quoteNumber ? `Quote ${existing.quoteNumber}` : 'Quote',
            'This quote has been accepted and locked. Unlock it as an owner or admin to make financial changes.'
          )
        }

        const { id, partItems, laborItems, ...quoteData } = data

        const hasWarrantyUpdate =
          quoteData.warrantyStatus !== undefined ||
          quoteData.warrantyMonths !== undefined ||
          quoteData.warrantyMileage !== undefined ||
          quoteData.warrantyNotes !== undefined

        const normQuoteWarranty = hasWarrantyUpdate
          ? normalizeWarranty({
              warrantyStatus:
                quoteData.warrantyStatus !== undefined
                  ? quoteData.warrantyStatus
                  : existing.warrantyStatus,
              warrantyMonths:
                quoteData.warrantyMonths !== undefined
                  ? quoteData.warrantyMonths
                  : existing.warrantyMonths,
              warrantyMileage:
                quoteData.warrantyMileage !== undefined
                  ? quoteData.warrantyMileage
                  : existing.warrantyMileage,
              warrantyNotes:
                quoteData.warrantyNotes !== undefined
                  ? quoteData.warrantyNotes
                  : existing.warrantyNotes,
            })
          : undefined

        const quote = await withTenant(organizationId, async (tx) => {
          const updated = await tx.quote.update({
            where: { id },
            data: {
              ...quoteData,
              validUntil: toSafeDate(quoteData.validUntil),
              discountType: quoteData.discountType === 'none' ? null : quoteData.discountType,
              warrantyStatus: normQuoteWarranty ? normQuoteWarranty.warrantyStatus : undefined,
              warrantyMonths: normQuoteWarranty ? normQuoteWarranty.warrantyMonths : undefined,
              warrantyMileage: normQuoteWarranty ? normQuoteWarranty.warrantyMileage : undefined,
              warrantyNotes: normQuoteWarranty ? normQuoteWarranty.warrantyNotes : undefined,
            },
          })

          if (partItems !== undefined) {
            await tx.quotePart.deleteMany({ where: { quoteId: id } })
            if (partItems.length > 0) {
              await tx.quotePart.createMany({
                data: partItems.map((p) => ({ ...p, quoteId: id })),
              })
            }
          }

          if (laborItems !== undefined) {
            await tx.quoteLabor.deleteMany({ where: { quoteId: id } })
            if (laborItems.length > 0) {
              await tx.quoteLabor.createMany({
                data: laborItems.map((l) => ({ ...l, quoteId: id })),
              })
            }
          }

          // Recompute from the lines just written rather than trusting the
          // totals the browser sent alongside them.
          return (await retotalQuote(id, organizationId, tx)) ?? updated
        })

        revalidatePath('/quotes')
        revalidatePath(`/quotes/${id}`)
        return quote
      }),
    {
      requiredPermissions: [{ action: PermissionAction.UPDATE, subject: PermissionSubject.QUOTES }],
      audit: ({ result }) => ({
        action: 'quote.update',
        entity: 'Quote',
        entityId: result.id,
        details: { key: 'quote_update', params: { ref: result.id } },
        metadata: { quoteId: result.id },
      }),
    }
  )
}

export async function updateQuoteStatus(quoteId: string, status: string) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const quote = await tx.quote.findFirst({
          where: { id: quoteId, organizationId },
        })
        if (!quote) throw new Error('Quote not found')

        await tx.quote.updateMany({
          where: { id: quoteId, organizationId },
          data: { status },
        })

        if (status === 'accepted') {
          await lockQuoteIfAccepted(tx, quoteId, organizationId, userId)
        }

        revalidatePath('/quotes')
        revalidatePath(`/quotes/${quoteId}`)
        return { success: true, quoteId, status }
      }),
    {
      requiredPermissions: [{ action: PermissionAction.UPDATE, subject: PermissionSubject.QUOTES }],
      audit: ({ result }) => ({
        action: 'quote.status',
        entity: 'Quote',
        entityId: result.quoteId,
        details: { key: 'quote_status', params: { status: result.status } },
        metadata: { quoteId: result.quoteId, status: result.status },
      }),
    }
  )
}

export async function deleteQuote(quoteId: string) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const quote = await tx.quote.findFirst({
          where: { id: quoteId, organizationId },
        })
        if (!quote) throw new Error('Quote not found')
        if (isDocumentLocked(quote)) {
          throw new DocumentLockedError(
            quote.quoteNumber ? `Quote ${quote.quoteNumber}` : 'Quote',
            'This quote has been accepted and locked. Unlock it as an owner or admin to make financial changes.'
          )
        }

        await tx.quote.deleteMany({ where: { id: quoteId, organizationId } })
        revalidatePath('/quotes')
        return { quoteId }
      }),
    {
      requiredPermissions: [{ action: PermissionAction.DELETE, subject: PermissionSubject.QUOTES }],
      audit: ({ result }) => ({
        action: 'quote.delete',
        entity: 'Quote',
        entityId: result.quoteId,
        details: { key: 'quote_delete', params: { ref: result.quoteId } },
        metadata: { quoteId: result.quoteId },
      }),
    }
  )
}

export async function convertQuoteToServiceRecord(quoteId: string, vehicleId: string) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const quote = await tx.quote.findFirst({
          where: { id: quoteId, organizationId },
          include: { partItems: true, laborItems: true, attachments: true },
        })
        if (!quote) throw new Error('Quote not found')

        const vehicle = await tx.vehicle.findFirst({
          where: { id: vehicleId, organizationId },
        })
        if (!vehicle) throw new Error('Vehicle not found')

        // Get settings for invoice number
        const [settings, org] = await Promise.all([
          tx.appSetting.findMany({
            where: { organizationId, key: { in: ['workshop.invoicePrefix'] } },
          }),
          db.organization.findUnique({
            where: { id: organizationId },
            select: { name: true },
          }),
        ])
        const settingsMap: Record<string, string> = {}
        for (const s of settings) settingsMap[s.key] = s.value
        // Was its own counter, starting at 1001 and ignoring
        // workshop.invoiceStartNumber, so a workshop numbering from 5000 got a
        // quote conversion numbered into invoices it had already issued.
        const invoiceNumber = await issueInvoiceNumber(organizationId, settingsMap, tx)

        const record = await withTenant(organizationId, async (tx) => {
          const created = await tx.serviceRecord.create({
            data: {
              organizationId,
              title: quote.title,
              description: quote.description,
              type: 'repair',
              status: 'pending',
              vehicleId,
              // Carried across so a job born from a tire hotel quote still knows
              // which set it is for, and which shelf it sits on. Losing it here
              // would put the technician back to asking.
              tireSetId: quote.tireSetId,
              shopName: org?.name || undefined,
              invoiceNumber,
              subtotal: quote.subtotal,
              taxRate: quote.taxRate,
              taxAmount: quote.taxAmount,
              taxInclusive: quote.taxInclusive,
              totalAmount: quote.totalAmount,
              cost: quote.totalAmount,
              discountType: quote.discountType,
              discountValue: quote.discountValue,
              discountAmount: quote.discountAmount,
              serviceDate: new Date(),
              startDateTime: new Date(),
              warrantyStatus: quote.warrantyStatus,
              warrantyMonths: quote.warrantyMonths,
              warrantyMileage: quote.warrantyMileage,
              warrantyNotes: quote.warrantyNotes,
              warrantyExpiresAt:
                quote.warrantyStatus === 'included' && quote.warrantyMonths
                  ? computeWarrantyExpiration(new Date(), quote.warrantyMonths)
                  : null,
            },
          })

          const includedParts = quote.partItems.filter((p) => !p.excluded)
          if (includedParts.length > 0) {
            await tx.servicePart.createMany({
              data: includedParts.map((p) => ({
                partNumber: p.partNumber,
                name: p.name,
                quantity: p.quantity,
                unit: p.unit,
                unitCost: p.unitCost,
                markupPercent: p.markupPercent,
                unitPrice: p.unitPrice,
                total: p.total,
                // Preserve the stock link so the job — and any later edit or
                // deletion of it — reconciles against the right inventory item.
                inventoryPartId: p.inventoryPartId,
                serviceRecordId: created.id,
              })),
            })

            // The quote itself never moved stock (it is only an estimate). The
            // conversion is the point of consumption, so deduct here — exactly
            // once, inside the same transaction that creates the job.
            await reconcileInventoryForParts(tx, organizationId, [], includedParts, {
              reason: 'quote_conversion',
              userId,
              serviceRecordId: created.id,
              serviceRecordLabel: created.invoiceNumber || created.title,
              note: `Converted from quote ${quote.quoteNumber ?? quote.id}`,
            })
          }

          const includedLabor = quote.laborItems.filter((l) => !l.excluded)
          if (includedLabor.length > 0) {
            await tx.serviceLabor.createMany({
              data: includedLabor.map((l) => ({
                description: l.description,
                hours: l.hours,
                rate: l.rate,
                total: l.total,
                pricingType: l.pricingType || 'hourly',
                serviceRecordId: created.id,
              })),
            })
          }

          // Copy attachments from quote to service record
          if (quote.attachments.length > 0) {
            const quotesDir = path.join(process.cwd(), 'data', 'uploads', organizationId, 'quotes')
            const servicesDir = path.join(
              process.cwd(),
              'data',
              'uploads',
              organizationId,
              'services'
            )
            await mkdir(servicesDir, { recursive: true })

            for (const att of quote.attachments) {
              try {
                // Extract filename from URL and build paths
                const filename = att.fileUrl.split('/').pop()!
                const srcPath = path.join(quotesDir, filename)
                const destPath = path.join(servicesDir, filename)
                await copyFile(srcPath, destPath)

                const newUrl = att.fileUrl.replace('/quotes/', '/services/')
                await tx.serviceAttachment.create({
                  data: {
                    fileName: att.fileName,
                    fileUrl: newUrl,
                    fileType: att.fileType,
                    fileSize: att.fileSize,
                    category: att.category === 'document' ? 'document' : 'image',
                    description: att.description,
                    includeInInvoice: att.includeInInvoice,
                    serviceRecordId: created.id,
                  },
                })
              } catch (err) {
                log.warn('Could not copy attachment while converting quote', {
                  file: att.fileName,
                  err,
                })
              }
            }
          }

          // Mark quote as converted
          await tx.quote.updateMany({
            where: { id: quoteId, organizationId },
            data: { status: 'converted', convertedToId: created.id },
          })
          await lockQuoteIfAccepted(tx, quoteId, organizationId, userId)

          return created
        })

        revalidatePath('/quotes')
        revalidatePath('/work-orders')
        revalidatePath(`/vehicles/${vehicleId}`)
        // Conversion consumed stock for any inventory-linked quote lines.
        await onInventoryChanged(organizationId)
        return { ...record, convertedFromQuoteId: quoteId }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) => ({
        action: 'quote.convert',
        entity: 'Quote',
        entityId: result.convertedFromQuoteId,
        details: {
          key: 'quote_convert',
          params: { ref: result.convertedFromQuoteId, serviceRecordId: result.id },
        },
        metadata: { quoteId: result.convertedFromQuoteId, serviceRecordId: result.id },
      }),
    }
  )
}
