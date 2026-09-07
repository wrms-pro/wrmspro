'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { AppError, NotFoundError } from '@/lib/errors'
import { Money } from '@/lib/money'
import { moneyFromColumn } from '@/lib/money-prisma'
import { assertTransition } from '../Lib/invoiceStatus'

const voidInvoiceSchema = z.object({
  invoiceId: z.string().min(1),
  /**
   * Required, and deliberately not optional with a default. "Voided" with no
   * reason is a row nobody can explain a year later, which is the situation
   * voiding rather than deleting exists to avoid.
   */
  reason: z.string().trim().min(3, 'Say why this invoice is being voided').max(1000),
  /**
   * Voiding an invoice that has money against it is allowed, because an
   * invoice can be settled and still turn out to have been wrong. It is not
   * allowed *by accident*: the caller has to say it knows.
   */
  acknowledgePayments: z.boolean().optional(),
})

/**
 * Withdraw an invoice.
 *
 * Keeps the row and its number — see `invoiceStatus.ts` for why deleting is
 * the wrong shape — records who withdrew it and why, and moves it to `void`,
 * which is terminal.
 *
 * Payments are not touched. Money that changed hands is a separate fact from
 * the document that asked for it, and refunding it is a decision somebody
 * makes, not a side effect of tidying up. The action refuses when payments
 * exist unless the caller acknowledges them, so nobody voids a paid invoice
 * without noticing that a refund is now owed.
 */
export async function voidInvoice(input: unknown) {
  return withAuth(
    async ({ organizationId, userId }) => {
      const data = voidInvoiceSchema.parse(input)

      return withTenant(organizationId, async (tx) => {
        const invoice = await tx.invoice.findFirst({
          where: { id: data.invoiceId, organizationId },
          select: {
            id: true,
            status: true,
            invoiceNumber: true,
            serviceRecordId: true,
            payments: { select: { amount: true } },
          },
        })
        if (!invoice) throw new NotFoundError('Invoice not found')

        assertTransition(invoice.status, 'void')

        const paid = invoice.payments.reduce(
          (sum, payment) => sum.add(moneyFromColumn(payment.amount)),
          Money.zero()
        )
        if (paid.isPositive() && !data.acknowledgePayments) {
          throw new AppError(
            'CONFLICT',
            `${paid.toString(2)} has already been paid against this invoice. ` +
              'Voiding it does not refund that money — the refund is a separate act. ' +
              'Confirm that you know before voiding.'
          )
        }

        await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            status: 'void',
            voidedAt: new Date(),
            voidReason: data.reason,
            voidedBy: userId,
          },
        })

        revalidatePath('/billing')
        revalidatePath(`/sales/${invoice.serviceRecordId}`)

        return {
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          paidAmount: paid.toString(2),
          reason: data.reason,
        }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.VOID, subject: PermissionSubject.INVOICES },
      ],
      audit: ({ result }) => ({
        action: 'invoice.void',
        entity: 'Invoice',
        entityId: result.invoiceId,
        details: {
          key: 'invoice_void',
          params: {
            number: result.invoiceNumber ?? result.invoiceId.slice(-8).toUpperCase(),
          },
        },
        metadata: {
          invoiceId: result.invoiceId,
          invoiceNumber: result.invoiceNumber,
          // The reason is the point of the record, so it goes in the audit log
          // as well as on the row -- the row can be corrected, the log cannot.
          reason: result.reason,
          paidAtVoid: result.paidAmount,
        },
      }),
    }
  )
}
