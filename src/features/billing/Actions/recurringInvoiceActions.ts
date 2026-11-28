'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { revalidatePath } from 'next/cache'
import {
  createRecurringInvoiceSchema,
  updateRecurringInvoiceSchema,
  type CreateRecurringInvoiceInput,
  type UpdateRecurringInvoiceInput,
} from '../Schema/recurringInvoiceSchema'
import { toSafeDate } from '@/lib/invoice-utils'
import { calculateStoredTotalsExact } from '@/lib/tax'
import { Money } from '@/lib/money'
import { lineTotal } from '@/features/inventory/Lib/partPricing'
import { issueInvoiceNumber } from '@/lib/document-numbers'
import { nextRunSkippingMissed } from '@/lib/recurrence'
import { factorFromColumn, moneyFromColumn } from '@/lib/money-prisma'

export async function getRecurringInvoices() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const invoices = await tx.recurringInvoice.findMany({
          where: { vehicle: { organizationId } },
          include: {
            vehicle: {
              select: {
                id: true,
                make: true,
                model: true,
                year: true,
                customer: { select: { id: true, name: true } },
              },
            },
            templateParts: true,
            templateLabor: true,
          },
          orderBy: { nextRunDate: 'asc' },
        })

        return invoices
      }),
    { requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.BILLING }] }
  )
}

export async function createRecurringInvoice(input: CreateRecurringInvoiceInput) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const parsed = createRecurringInvoiceSchema.parse(input)

        // Verify vehicle belongs to org
        const vehicle = await tx.vehicle.findFirst({
          where: { id: parsed.vehicleId, organizationId },
        })
        if (!vehicle) throw new Error('Vehicle not found')

        // If the caller didn't explicitly set taxInclusive, inherit the org's
        // current default so new templates match the org's tax mode setting.
        let taxInclusive = parsed.taxInclusive
        if (input && typeof input === 'object' && !('taxInclusive' in input)) {
          const setting = await tx.appSetting.findUnique({
            where: { organizationId_key: { organizationId, key: 'workshop.taxInclusive' } },
            select: { value: true },
          })
          taxInclusive = setting?.value === 'true'
        }

        const invoice = await tx.recurringInvoice.create({
          data: {
            title: parsed.title,
            description: parsed.description,
            frequency: parsed.frequency,
            nextRunDate: toSafeDate(parsed.nextRunDate) ?? new Date(),
            endDate: toSafeDate(parsed.endDate) ?? null,
            vehicleId: parsed.vehicleId,
            type: parsed.type,
            cost: parsed.cost,
            taxRate: parsed.taxRate,
            taxInclusive,
            invoiceNotes: parsed.invoiceNotes,
            templateParts: {
              create: parsed.templateParts.map((p) => ({
                name: p.name,
                partNumber: p.partNumber,
                quantity: p.quantity,
                unitPrice: p.unitPrice,
              })),
            },
            templateLabor: {
              create: parsed.templateLabor.map((l) => ({
                description: l.description,
                hours: l.hours,
                rate: l.rate,
              })),
            },
          },
        })

        revalidatePath('/billing/recurring')
        return invoice
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.BILLING },
      ],
      audit: ({ result }) => ({
        action: 'recurringInvoice.create',
        entity: 'RecurringInvoice',
        entityId: result.id,
        details: { key: 'recurringInvoice_create', params: { title: result.title } },
        metadata: { recurringInvoiceId: result.id },
      }),
    }
  )
}

export async function updateRecurringInvoice(input: UpdateRecurringInvoiceInput) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const parsed = updateRecurringInvoiceSchema.parse(input)

        const existing = await tx.recurringInvoice.findFirst({
          where: { id: parsed.id, vehicle: { organizationId } },
        })
        if (!existing) throw new Error('Recurring invoice not found')

        if (parsed.vehicleId) {
          const vehicle = await tx.vehicle.findFirst({
            where: { id: parsed.vehicleId, organizationId },
          })
          if (!vehicle) throw new Error('Vehicle not found')
        }

        // Update main record.
        //
        // This was `db.$transaction`, which inside the enclosing tenant
        // transaction would have opened a second one on another connection --
        // outside the tenant setting and outside the caller's atomicity.
        // `withTenant` is reentrant: it joins the transaction already open.
        const updated = await withTenant(organizationId, async (tx) => {
          // Delete existing template items if new ones provided
          if (parsed.templateParts) {
            await tx.recurringPart.deleteMany({ where: { recurringInvoiceId: parsed.id } })
          }
          if (parsed.templateLabor) {
            await tx.recurringLabor.deleteMany({ where: { recurringInvoiceId: parsed.id } })
          }

          return tx.recurringInvoice.update({
            where: { id: parsed.id },
            data: {
              ...(parsed.title !== undefined && { title: parsed.title }),
              ...(parsed.description !== undefined && { description: parsed.description }),
              ...(parsed.frequency !== undefined && { frequency: parsed.frequency }),
              ...(parsed.nextRunDate !== undefined && {
                nextRunDate: toSafeDate(parsed.nextRunDate) ?? new Date(),
              }),
              ...(parsed.endDate !== undefined && { endDate: toSafeDate(parsed.endDate) ?? null }),
              ...(parsed.vehicleId !== undefined && { vehicleId: parsed.vehicleId }),
              ...(parsed.type !== undefined && { type: parsed.type }),
              ...(parsed.cost !== undefined && { cost: parsed.cost }),
              ...(parsed.taxRate !== undefined && { taxRate: parsed.taxRate }),
              ...(parsed.taxInclusive !== undefined && { taxInclusive: parsed.taxInclusive }),
              ...(parsed.invoiceNotes !== undefined && { invoiceNotes: parsed.invoiceNotes }),
              ...(parsed.templateParts && {
                templateParts: {
                  create: parsed.templateParts.map((p) => ({
                    name: p.name,
                    partNumber: p.partNumber,
                    quantity: p.quantity,
                    unitPrice: p.unitPrice,
                  })),
                },
              }),
              ...(parsed.templateLabor && {
                templateLabor: {
                  create: parsed.templateLabor.map((l) => ({
                    description: l.description,
                    hours: l.hours,
                    rate: l.rate,
                  })),
                },
              }),
            },
          })
        })

        revalidatePath('/billing/recurring')
        return updated
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.BILLING },
      ],
      audit: ({ result }) => ({
        action: 'recurringInvoice.update',
        entity: 'RecurringInvoice',
        entityId: result.id,
        details: { key: 'recurringInvoice_update', params: { title: result.title } },
        metadata: { recurringInvoiceId: result.id },
      }),
    }
  )
}

export async function deleteRecurringInvoice(id: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const existing = await tx.recurringInvoice.findFirst({
          where: { id, vehicle: { organizationId } },
        })
        if (!existing) throw new Error('Recurring invoice not found')

        await tx.recurringInvoice.delete({ where: { id } })

        revalidatePath('/billing/recurring')
        return { deleted: true, recurringInvoiceId: id }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.DELETE, subject: PermissionSubject.BILLING },
      ],
      audit: ({ result }) => ({
        action: 'recurringInvoice.delete',
        entity: 'RecurringInvoice',
        entityId: result.recurringInvoiceId,
        details: { key: 'recurringInvoice_delete', params: { id: result.recurringInvoiceId } },
        metadata: { recurringInvoiceId: result.recurringInvoiceId },
      }),
    }
  )
}

export async function toggleRecurringInvoice(id: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const existing = await tx.recurringInvoice.findFirst({
          where: { id, vehicle: { organizationId } },
        })
        if (!existing) throw new Error('Recurring invoice not found')

        const updated = await tx.recurringInvoice.update({
          where: { id },
          data: { isActive: !existing.isActive },
        })

        revalidatePath('/billing/recurring')
        return updated
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.BILLING },
      ],
    }
  )
}

export async function processRecurringInvoices() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const now = new Date()

        const dueInvoices = await tx.recurringInvoice.findMany({
          where: {
            isActive: true,
            nextRunDate: { lte: now },
            vehicle: { organizationId },
          },
          include: {
            templateParts: true,
            templateLabor: true,
            vehicle: { select: { organizationId: true } },
          },
        })

        const results: { id: string; serviceRecordId: string }[] = []

        for (const ri of dueInvoices) {
          const invoiceNumber = await issueInvoiceNumber(organizationId)

          // Calculate totals, exactly -- this writes a billable invoice.
          const subtotalMoney = Money.sum([
            moneyFromColumn(ri.cost),
            ...ri.templateParts.map((p) =>
              moneyFromColumn(p.unitPrice).multiply(factorFromColumn(p.quantity))
            ),
            ...ri.templateLabor.map((l) =>
              moneyFromColumn(l.rate).multiply(factorFromColumn(l.hours))
            ),
          ])
          const recurringTotals = calculateStoredTotalsExact({
            subtotal: subtotalMoney,
            discountAmount: Money.zero(),
            taxRate: ri.taxRate,
            taxInclusive: ri.taxInclusive,
          })
          const subtotal = recurringTotals.subtotal.toNumber()
          const taxAmount = recurringTotals.taxAmount.toNumber()
          const totalAmount = recurringTotals.totalAmount.toNumber()

          const serviceRecord = await withTenant(organizationId, async (tx) => {
            const sr = await tx.serviceRecord.create({
              data: {
                organizationId,
                title: ri.title,
                description: ri.description,
                type: ri.type,
                status: 'completed',
                cost: ri.cost,
                serviceDate: now,
                startDateTime: now,
                invoiceNotes: ri.invoiceNotes,
                subtotal,
                taxRate: ri.taxRate,
                taxInclusive: ri.taxInclusive,
                taxAmount,
                totalAmount,
                invoiceNumber,
                vehicleId: ri.vehicleId,
                partItems: {
                  create: ri.templateParts.map((p) => ({
                    name: p.name,
                    partNumber: p.partNumber,
                    quantity: p.quantity,
                    unitPrice: p.unitPrice,
                    total: lineTotal(p.quantity, p.unitPrice),
                  })),
                },
                laborItems: {
                  create: ri.templateLabor.map((l) => ({
                    description: l.description,
                    hours: l.hours,
                    rate: l.rate,
                    // lineTotal, not hours * rate: 2.3 * 95 is 218.49999999999997
                    // as a double, and this value is stored. The parts line above
                    // has always used it; labour was missed.
                    total: lineTotal(l.hours, l.rate),
                  })),
                },
              },
            })

            // Update recurring invoice
            // Same rule as the cron: missed periods are skipped, not billed. If
            // this advanced a single period instead, a back-dated schedule run
            // from here would still be due the moment it was saved, and the cron
            // would pick it up on the hour and raise the flood anyway.
            const nextRunDate = nextRunSkippingMissed(ri.nextRunDate, ri.frequency, now)
            const shouldDeactivate = ri.endDate && nextRunDate > ri.endDate

            await tx.recurringInvoice.update({
              where: { id: ri.id },
              data: {
                lastRunAt: now,
                runCount: { increment: 1 },
                nextRunDate,
                ...(shouldDeactivate && { isActive: false }),
              },
            })

            return sr
          })

          results.push({ id: ri.id, serviceRecordId: serviceRecord.id })
        }

        revalidatePath('/billing')
        revalidatePath('/billing/recurring')

        return { processed: results.length, results }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.BILLING },
      ],
    }
  )
}
