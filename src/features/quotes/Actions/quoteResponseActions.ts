'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { notify } from '@/lib/notify'
import { canAcceptQuote, OPEN_QUOTE_STATUSES } from '../Lib/quoteExpiry'
import { lockQuoteIfAccepted } from '@/lib/document-lock.server'
import { z } from 'zod'

const respondToQuoteSchema = z.object({
  organizationId: z.string().min(1),
  quoteId: z.string().min(1),
  publicToken: z.string().min(1),
  action: z.enum(['accepted', 'changes_requested']),
  message: z.string().optional(),
})

/**
 * Public action — no auth required.
 * Customer accepts or requests changes on a shared quote page.
 */
export async function respondToQuote(input: unknown) {
  const data = respondToQuoteSchema.parse(input)

  // The workshop comes from the share link's own URL, so the token is checked
  // inside it rather than across every workshop. Without an organisation there
  // is nothing for the row-level policies to compare against, and this lookup
  // would match nothing once they are enforced.
  const outcome = await withTenant(data.organizationId, async (tx) => {
    const quote = await tx.quote.findFirst({
      where: {
        id: data.quoteId,
        publicToken: data.publicToken,
        organizationId: data.organizationId,
      },
      include: { customer: { select: { name: true } } },
    })
    if (!quote) return { error: 'Quote not found' as const }

    // Only allow response on quotes that are draft or sent
    if (!(OPEN_QUOTE_STATUSES as readonly string[]).includes(quote.status)) {
      return { error: 'This quote can no longer be updated' as const }
    }

    // `validUntil` was stored, printed on the PDF and shown on the share page,
    // and read by nothing. A customer could open a link from eight months ago
    // and accept it at eight-month-old prices, and the workshop would have a
    // quote marked `accepted` with nothing to say it should not be.
    //
    // Acceptance only. Requesting changes on an expired quote is a question
    // rather than a commitment, and it is how the conversation restarts.
    if (data.action === 'accepted' && !canAcceptQuote(quote)) {
      return { error: 'This quote has expired' as const }
    }

    // Status and message written in the same transaction that read the status,
    // so two responses arriving together cannot both pass the check above.
    await tx.quote.update({
      where: { id: data.quoteId },
      data: {
        status: data.action,
        customerMessage: data.message || null,
      },
    })
    if (data.action === 'accepted') {
      await lockQuoteIfAccepted(tx, data.quoteId, data.organizationId, null)
    }
    return { quote }
  })

  if ('error' in outcome) {
    return { success: false, error: outcome.error }
  }
  const { quote } = outcome

  if (quote.organizationId) {
    const customerName = quote.customer?.name || 'A customer'
    const actionLabel = data.action === 'accepted' ? 'accepted' : 'requested changes on'
    notify({
      organizationId: quote.organizationId,
      type: 'quote_response',
      title: `Quote ${data.action === 'accepted' ? 'Accepted' : 'Changes Requested'}`,
      message: `${customerName} ${actionLabel} quote ${quote.quoteNumber || quote.title}`,
      entityType: 'quote',
      entityId: quote.id,
      entityUrl: `/quotes/${quote.id}`,
    })
  }

  return { success: true }
}

/**
 * Authenticated — fetch quotes with customer responses (accepted / changes_requested).
 */
export async function getQuoteResponses() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const quotes = await tx.quote.findMany({
          where: {
            organizationId,
            status: { in: ['accepted', 'changes_requested'] },
          },
          select: {
            id: true,
            title: true,
            quoteNumber: true,
            status: true,
            customerMessage: true,
            totalAmount: true,
            updatedAt: true,
            vehicleId: true,
            customer: {
              select: { name: true },
            },
            vehicle: {
              select: { id: true, make: true, model: true, year: true },
            },
          },
          orderBy: { updatedAt: 'desc' },
          take: 20,
        })
        return quotes
      }),
    { requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.QUOTES }] }
  )
}

/**
 * Authenticated — acknowledge a customer response by setting the quote back to a working status.
 */
export async function acknowledgeQuoteResponse(quoteId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const quote = await tx.quote.findFirst({
          where: { id: quoteId, organizationId },
        })
        if (!quote) throw new Error('Quote not found')

        await tx.quote.update({
          where: { id: quoteId },
          data: { status: 'draft', customerMessage: null },
        })

        return { success: true }
      }),
    {
      requiredPermissions: [{ action: PermissionAction.UPDATE, subject: PermissionSubject.QUOTES }],
    }
  )
}
