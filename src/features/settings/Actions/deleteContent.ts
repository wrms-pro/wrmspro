'use server'

import { db } from '@/lib/db'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { demoGuard } from '@/lib/demo'
import { deleteStoredFile } from '@/lib/storage'

const deleteContentSchema = z.object({
  vehicles: z.boolean().default(false),
  customers: z.boolean().default(false),
  quotes: z.boolean().default(false),
  inventory: z.boolean().default(false),
  inspections: z.boolean().default(false),
  technicians: z.boolean().default(false),
  inspectionTemplates: z.boolean().default(false),
  notifications: z.boolean().default(false),
  smsMessages: z.boolean().default(false),
  scheduledMessages: z.boolean().default(false),
  customFields: z.boolean().default(false),
})

export async function deleteContent(input: unknown) {
  return withAuth(
    async ({ organizationId, isAdmin }) => {
      // This cascades through vehicles, customers, quotes, inventory and every
      // service record, invoice and payment hanging off them.
      //
      // withAuth was called with no requiredPermissions, and an empty list is
      // `[].every(...)` -- true for everyone. So a mechanic holding a custom role
      // with nothing ticked could wipe the workshop's business records, and the
      // typed confirmation in the dialog was the only thing in the way. A
      // confirmation is a speed bump, not authorization: the settings page shows
      // this button to every member, and the page has no permission check of its
      // own.
      //
      // isAdmin means super admin, owner, admin, or a custom role marked as
      // administrator -- the same predicate cancelInvitation already uses.
      if (!isAdmin) {
        throw new Error('Only owners and admins can delete workshop content')
      }
      demoGuard()
      if (!organizationId) {
        throw new Error('No organization found')
      }

      const selections = deleteContentSchema.parse(input)

      if (!Object.values(selections).some(Boolean)) {
        throw new Error('No content types selected')
      }

      const deleted: string[] = []
      const filesToClean: string[] = []

      // One transaction for the whole deletion. This is the most destructive
      // thing the product does -- it cascades through every service record,
      // invoice and payment in the workshop -- and it ran as a dozen separate
      // statements. A failure part way through left vehicles gone and quotes
      // still there, with nothing to say which half had happened.
      //
      // The file cleanup stays outside it, below: unlinking cannot be rolled
      // back, so it has to follow a commit rather than share it.
      await withTenant(
        organizationId,
        async (tx) => {
          // --- Vehicles ---
          // Cascades: ServiceRecord (-> PartItem, LaborItem, ServiceAttachment, Payment),
          //           Note, FuelLog, Reminder, Quote (vehicle-linked), RecurringInvoice
          if (selections.vehicles) {
            // Collect files to clean up
            const vehicleImages = await tx.vehicle.findMany({
              where: { organizationId },
              select: { imageUrl: true },
            })
            for (const v of vehicleImages) {
              if (v.imageUrl) filesToClean.push(v.imageUrl)
            }

            const attachments = await tx.serviceAttachment.findMany({
              where: { serviceRecord: { organizationId } },
              select: { fileUrl: true },
            })
            for (const att of attachments) {
              filesToClean.push(att.fileUrl)
            }

            await tx.vehicle.deleteMany({ where: { organizationId } })
            // Counter sales have no vehicle so the cascade above misses them, but
            // their attachment files were already collected for cleanup — delete the
            // records too so no orphaned work orders survive.
            await tx.serviceRecord.deleteMany({ where: { organizationId } })
            deleted.push('vehicles')
          }

          // --- Quotes ---
          // Cascades: QuotePart, QuoteLabor
          // If vehicles were already deleted, vehicle-linked quotes are gone via cascade.
          // This handles org-level quotes (and any remaining if vehicles weren't deleted).
          if (selections.quotes) {
            await tx.quote.deleteMany({ where: { organizationId } })
            deleted.push('quotes')
          }

          // --- Customers ---
          // Vehicles with this customer get customerId set to null (SetNull).
          // Quotes with this customer get customerId set to null (SetNull).
          if (selections.customers) {
            await tx.customer.deleteMany({ where: { organizationId } })
            deleted.push('customers')
          }

          // --- Inspections ---
          // Cascades: InspectionItem, InspectionQuoteRequest
          if (selections.inspections) {
            await tx.inspection.deleteMany({ where: { organizationId } })
            deleted.push('inspections')
          }

          // --- Technicians ---
          // ServiceRecords/Inspections with this technician get technicianId set to null (SetNull).
          if (selections.technicians) {
            await tx.technician.deleteMany({ where: { organizationId } })
            deleted.push('technicians')
          }

          // --- Inspection Templates ---
          // Cascades: InspectionTemplateSection -> InspectionTemplateItem
          // Inspections reference templates (no cascade), so delete remaining inspections first.
          if (selections.inspectionTemplates) {
            if (!selections.inspections) {
              await tx.inspection.deleteMany({ where: { organizationId } })
              deleted.push('inspections')
            }
            await tx.inspectionTemplate.deleteMany({ where: { organizationId } })
            deleted.push('inspectionTemplates')
          }

          // --- Inventory ---
          if (selections.inventory) {
            const parts = await tx.inventoryPart.findMany({
              where: { organizationId },
              select: { imageUrl: true },
            })
            for (const part of parts) {
              if (part.imageUrl) filesToClean.push(part.imageUrl)
            }

            await tx.inventoryPart.deleteMany({ where: { organizationId } })
            deleted.push('inventory')
          }

          // --- Notifications ---
          if (selections.notifications) {
            await tx.notification.deleteMany({ where: { organizationId } })
            deleted.push('notifications')
          }

          // --- SMS Messages ---
          if (selections.smsMessages) {
            await tx.smsMessage.deleteMany({ where: { organizationId } })
            deleted.push('smsMessages')
          }

          // --- Scheduled Messages ---
          if (selections.scheduledMessages) {
            await tx.scheduledMessage.deleteMany({ where: { organizationId } })
            deleted.push('scheduledMessages')
          }

          // --- Custom Fields ---
          // Cascades: CustomFieldValue
          if (selections.customFields) {
            await tx.customFieldDefinition.deleteMany({ where: { organizationId } })
            deleted.push('customFields')
          }
        },
        // Deleting a workshop's entire history is one statement per table but a
        // large one each; the default fifteen seconds is not enough.
        { timeout: 120_000 }
      )

      // Through the driver, so this keeps deleting when storage moves off local
      // disk rather than silently leaving every file behind.
      for (const fileUrl of filesToClean) {
        try {
          await deleteStoredFile(fileUrl)
        } catch {
          // File may already be missing
        }
      }

      revalidatePath('/')
      revalidatePath('/vehicles')
      revalidatePath('/customers')
      revalidatePath('/quotes')
      revalidatePath('/inventory')
      revalidatePath('/inspections')
      revalidatePath('/technicians')
      revalidatePath('/settings')
      revalidatePath('/settings/account')

      return { deleted }
    },
    {
      audit: ({ result }) => ({
        action: 'settings.deleteContent',
        entity: 'Organization',
        details: { key: 'settings_deleteContent', params: { items: result.deleted.join(', ') } },
        metadata: { deleted: result.deleted },
      }),
    }
  )
}

export async function getContentCounts() {
  return withAuth(async ({ organizationId }) => {
    if (!organizationId) {
      return {
        vehicles: 0,
        customers: 0,
        quotes: 0,
        inventory: 0,
        inspections: 0,
        technicians: 0,
        inspectionTemplates: 0,
        notifications: 0,
        smsMessages: 0,
        scheduledMessages: 0,
        customFields: 0,
      }
    }

    const [
      vehicles,
      customers,
      quotes,
      inventory,
      inspections,
      technicians,
      inspectionTemplates,
      notifications,
      smsMessages,
      scheduledMessages,
      customFields,
      //
      // Counted in one transaction, so the confirmation dialog cannot show a
      // figure for one table read before a change and another read after it.
    ] = await withTenant(organizationId, async (tx) => [
      await tx.vehicle.count({ where: { organizationId } }),
      await tx.customer.count({ where: { organizationId } }),
      await tx.quote.count({ where: { organizationId } }),
      await tx.inventoryPart.count({ where: { organizationId } }),
      await tx.inspection.count({ where: { organizationId } }),
      await tx.technician.count({ where: { organizationId } }),
      await tx.inspectionTemplate.count({ where: { organizationId } }),
      await tx.notification.count({ where: { organizationId } }),
      await tx.smsMessage.count({ where: { organizationId } }),
      await tx.scheduledMessage.count({ where: { organizationId } }),
      await tx.customFieldDefinition.count({ where: { organizationId } }),
    ])

    return {
      vehicles,
      customers,
      quotes,
      inventory,
      inspections,
      technicians,
      inspectionTemplates,
      notifications,
      smsMessages,
      scheduledMessages,
      customFields,
    }
  })
}
