'use server'

import { revalidatePath } from 'next/cache'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { demoGuard } from '@/lib/demo'

/**
 * Unlocks a locked invoice (settled/paid) so financial items can be corrected.
 * Restricted strictly to workshop owners and admins, with mandatory audit logging.
 */
export async function unlockInvoice(serviceRecordId: string, reason?: string) {
  return withAuth(
    async ({ organizationId, userId, isAdmin }) => {
      demoGuard()
      if (!isAdmin) {
        throw new Error('Only an owner or admin can unlock a locked invoice.')
      }

      return withTenant(organizationId, async (tx) => {
        const record = await tx.serviceRecord.findFirst({
          where: { id: serviceRecordId, organizationId },
          select: { id: true, vehicleId: true, invoiceNumber: true, lockedAt: true },
        })
        if (!record) throw new Error('Invoice not found')

        const now = new Date()
        await tx.serviceRecord.update({
          where: { id: record.id },
          data: {
            lockedAt: null,
            editUnlockedAt: now,
            editUnlockedById: userId,
          },
        })

        revalidatePath(
          record.vehicleId
            ? `/vehicles/${record.vehicleId}/service/${record.id}`
            : `/sales/${record.id}`
        )
        revalidatePath('/billing')

        return {
          unlocked: true,
          serviceRecordId: record.id,
          invoiceNumber: record.invoiceNumber,
          unlockedAt: now.toISOString(),
          reason: reason?.trim() || null,
        }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) => ({
        action: 'invoice.unlock',
        entity: 'ServiceRecord',
        entityId: result.serviceRecordId,
        details: {
          key: 'invoice_unlock',
          params: { ref: result.invoiceNumber || result.serviceRecordId },
        },
        metadata: {
          serviceRecordId: result.serviceRecordId,
          invoiceNumber: result.invoiceNumber,
          reason: result.reason,
        },
      }),
    }
  )
}

/**
 * Unlocks an accepted/converted quote so items can be adjusted.
 * Restricted strictly to workshop owners and admins, with mandatory audit logging.
 */
export async function unlockQuote(quoteId: string, reason?: string) {
  return withAuth(
    async ({ organizationId, userId, isAdmin }) => {
      demoGuard()
      if (!isAdmin) {
        throw new Error('Only an owner or admin can unlock a locked quote.')
      }

      return withTenant(organizationId, async (tx) => {
        const quote = await tx.quote.findFirst({
          where: { id: quoteId, organizationId },
          select: { id: true, quoteNumber: true, lockedAt: true },
        })
        if (!quote) throw new Error('Quote not found')

        const now = new Date()
        await tx.quote.update({
          where: { id: quote.id },
          data: {
            lockedAt: null,
            editUnlockedAt: now,
            editUnlockedById: userId,
          },
        })

        revalidatePath('/quotes')
        revalidatePath(`/quotes/${quote.id}`)

        return {
          unlocked: true,
          quoteId: quote.id,
          quoteNumber: quote.quoteNumber,
          unlockedAt: now.toISOString(),
          reason: reason?.trim() || null,
        }
      })
    },
    {
      requiredPermissions: [{ action: PermissionAction.UPDATE, subject: PermissionSubject.QUOTES }],
      audit: ({ result }) => ({
        action: 'quote.unlock',
        entity: 'Quote',
        entityId: result.quoteId,
        details: {
          key: 'quote_unlock',
          params: { ref: result.quoteNumber || result.quoteId },
        },
        metadata: {
          quoteId: result.quoteId,
          quoteNumber: result.quoteNumber,
          reason: result.reason,
        },
      }),
    }
  )
}
