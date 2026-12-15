'use server'

/**
 * Ported from TorqVoice PR #714 (Elastic License 2.0, Copyright Origo One / TorqVoice contributors)
 * and adapted for WRMS Pro multi-tenant `withTenant`, `requireActiveSubscription`, Decimal storage,
 * and Australian GST compliance. See docs/legal/third-party-software.md.
 */

import { revalidatePath } from 'next/cache'
import { getTranslations } from 'next-intl/server'
import { assertInvoiceEditable, lockInvoiceIfPaidInFull } from '@/lib/document-lock.server'
import { requireActiveSubscription } from '@/lib/features'
import { toSafeDate } from '@/lib/invoice-utils'
import { Money } from '@/lib/money'
import { columnFromMoney, moneyFromColumn } from '@/lib/money-prisma'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { withTenant } from '@/lib/tenant-db'
import { withAuth } from '@/lib/with-auth'
import { calculateShopFee, readShopFeeConfig } from '@/features/invoices/Lib/shopFee'
import { acceptLessTotals, roundMoney2 } from '../Lib/acceptLess'
import { acceptLessSchema } from '../Schema/paymentSchema'

function formatAud(amount: number, currencyCode: string): string {
  try {
    return new Intl.NumberFormat('en-AU', {
      style: 'currency',
      currency: currencyCode || 'AUD',
    }).format(amount)
  } catch {
    return `$${amount.toFixed(2)}`
  }
}

/**
 * Settles an invoice for less than its total by applying a GST-recomputed fixed
 * discount equal to the write-off and recording any remaining unpaid portion
 * as a payment so the invoice settles to $0.00 balance due.
 */
export async function acceptLessPayment(input: unknown) {
  return withAuth(
    async ({ organizationId, userId }) => {
      await requireActiveSubscription(organizationId, 'record payments')
      const data = acceptLessSchema.parse(input)
      const accepted = roundMoney2(data.amount)
      const paymentDate = toSafeDate(data.date) ?? new Date()

      const txOutcome = await withTenant(organizationId, async (tx) => {
        const record = await tx.serviceRecord.findFirst({
          where: { id: data.serviceRecordId, organizationId },
          select: {
            id: true,
            vehicleId: true,
            title: true,
            invoiceNumber: true,
            customerId: true,
            invoiceDate: true,
            invoiceDueDate: true,
            manuallyPaid: true,
          },
        })
        if (!record) throw new Error('Service record not found')

        const lockedRows = await tx.$queryRaw<
          {
            status: string
            totalAmount: unknown
            taxRate: unknown
            taxInclusive: boolean
          }[]
        >`
          SELECT "status", "totalAmount", "taxRate", "taxInclusive"
          FROM "public"."service_records"
          WHERE "id" = ${record.id} AND "organizationId" = ${organizationId}
          FOR UPDATE
        `
        const job = lockedRows[0]
        if (!job) throw new Error('Service record not found')
        if (job.status === 'cancelled') {
          throw new Error('Cannot settle a cancelled invoice')
        }
        await assertInvoiceEditable(record.id, organizationId, tx)

        const [paidAgg, parts, labor, settingsRows] = await Promise.all([
          tx.payment.aggregate({
            where: { serviceRecordId: record.id },
            _sum: { amount: true },
          }),
          tx.servicePart.findMany({
            where: { serviceRecordId: record.id },
            select: { total: true },
          }),
          tx.serviceLabor.findMany({
            where: { serviceRecordId: record.id },
            select: { total: true },
          }),
          tx.appSetting.findMany({
            where: {
              organizationId,
              key: {
                in: [
                  'workshop.currencyCode',
                  'invoice.shopFeeEnabled',
                  'invoice.shopFeeName',
                  'invoice.shopFeeAppliesTo',
                  'invoice.shopFeePercent',
                  'invoice.shopFeeCap',
                ],
              },
            },
            select: { key: true, value: true },
          }),
        ])

        const settingsMap: Record<string, string> = {}
        for (const s of settingsRows) settingsMap[s.key] = s.value
        const currencyCode = settingsMap['workshop.currencyCode'] || 'AUD'

        const paid = moneyFromColumn(paidAgg._sum.amount ?? 0)
          .round(2)
          .toNumber()
        const currentTotal = moneyFromColumn(job.totalAmount as number)
          .round(2)
          .toNumber()

        if (accepted >= currentTotal) {
          return {
            refused: 'notLess' as const,
            total: currentTotal,
            paid,
            currencyCode,
            record,
          }
        }
        if (accepted < paid) {
          return {
            refused: 'belowPaid' as const,
            total: currentTotal,
            paid,
            currencyCode,
            record,
          }
        }

        const partsSubtotal = Money.sum(parts.map((line) => moneyFromColumn(line.total)))
        const laborSubtotal = Money.sum(labor.map((line) => moneyFromColumn(line.total)))
        const shopFee = calculateShopFee({
          partsSubtotal,
          laborSubtotal,
          config: readShopFeeConfig(settingsMap),
          documentType: 'invoice',
        })
        const subtotal = partsSubtotal.add(laborSubtotal).add(shopFee.amount).round(2).toNumber()

        const found = acceptLessTotals({
          subtotal,
          taxRate: Number(job.taxRate ?? 0),
          taxInclusive: Boolean(job.taxInclusive),
          accepted,
        })
        if (!found) {
          return {
            refused: 'notLess' as const,
            total: currentTotal,
            paid,
            currencyCode,
            record,
          }
        }
        if ('unreachable' in found) {
          return {
            refused: 'unreachable' as const,
            total: currentTotal,
            paid,
            nearest: found.unreachable,
            currencyCode,
            record,
          }
        }

        const discountCol = columnFromMoney(Money.fromNumber(found.totals.discountAmount))
        const subtotalCol = columnFromMoney(Money.fromNumber(found.totals.subtotal))
        const taxCol = columnFromMoney(Money.fromNumber(found.totals.taxAmount))
        const totalCol = columnFromMoney(Money.fromNumber(found.totals.totalAmount))

        await tx.serviceRecord.update({
          where: { id: record.id },
          data: {
            subtotal: subtotalCol,
            discountType: 'fixed',
            discountValue: discountCol,
            discountAmount: discountCol,
            taxAmount: taxCol,
            totalAmount: totalCol,
          },
        })

        const sharedInvoiceData = {
          subtotal: subtotalCol,
          discountType: 'fixed',
          discountValue: discountCol,
          discountAmount: discountCol,
          taxRate: Number(job.taxRate ?? 0),
          taxInclusive: Boolean(job.taxInclusive),
          taxAmount: taxCol,
          totalAmount: totalCol,
        }

        await tx.invoice.upsert({
          where: { serviceRecordId: record.id },
          update: sharedInvoiceData,
          create: {
            ...sharedInvoiceData,
            serviceRecordId: record.id,
            organizationId,
            customerId: record.customerId,
            invoiceNumber: record.invoiceNumber,
            invoiceDate: record.invoiceDate,
            invoiceDueDate: record.invoiceDueDate,
            manuallyPaid: record.manuallyPaid,
          },
        })

        const remaining = Money.fromNumber(found.totals.totalAmount)
          .subtract(Money.fromNumber(paid))
          .round(2)
          .toNumber()
        const payment =
          remaining > 0
            ? await tx.payment.create({
                data: {
                  serviceRecordId: record.id,
                  amount: remaining,
                  date: paymentDate,
                  method: data.method,
                  note: data.note || null,
                },
              })
            : null

        await lockInvoiceIfPaidInFull(tx, record.id, organizationId, userId)

        return {
          refused: null,
          record,
          currencyCode,
          payment,
          previousTotal: currentTotal,
          totalAmount: found.totals.totalAmount,
          writtenOff: Money.fromNumber(currentTotal)
            .subtract(Money.fromNumber(found.totals.totalAmount))
            .round(2)
            .toNumber(),
        }
      })

      if (txOutcome.refused) {
        const t = await getTranslations('service.payments.acceptLess')
        if (txOutcome.refused === 'unreachable' && txOutcome.nearest) {
          throw new Error(
            t('unreachable', {
              amount: formatAud(accepted, txOutcome.currencyCode),
              below: formatAud(txOutcome.nearest.below, txOutcome.currencyCode),
              above: formatAud(txOutcome.nearest.above, txOutcome.currencyCode),
            })
          )
        }
        throw new Error(
          txOutcome.refused === 'belowPaid'
            ? t('belowPaid', { amount: formatAud(txOutcome.paid, txOutcome.currencyCode) })
            : t('notLess', { amount: formatAud(txOutcome.total, txOutcome.currencyCode) })
        )
      }

      revalidatePath(
        txOutcome.record.vehicleId
          ? `/vehicles/${txOutcome.record.vehicleId}/service/${txOutcome.record.id}`
          : `/sales/${txOutcome.record.id}`
      )

      return {
        serviceRecordId: txOutcome.record.id,
        paymentId: txOutcome.payment?.id ?? null,
        amount: txOutcome.payment ? Number(txOutcome.payment.amount) : 0,
        previousTotal: txOutcome.previousTotal,
        totalAmount: txOutcome.totalAmount,
        writtenOff: txOutcome.writtenOff,
        jobRef: txOutcome.record.invoiceNumber || txOutcome.record.title || txOutcome.record.id,
        currencyCode: txOutcome.currencyCode,
      }
    },
    {
      actionName: 'acceptLessPayment',
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.BILLING },
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) => ({
        action: 'payment.accept_less',
        entity: 'ServiceRecord',
        entityId: result.serviceRecordId,
        details: {
          key: 'payment_accept_less',
          params: {
            amount: result.totalAmount,
            currency: result.currencyCode,
            ref: result.jobRef,
          },
        },
        metadata: {
          serviceRecordId: result.serviceRecordId,
          paymentId: result.paymentId,
          amount: result.amount,
          previousTotal: result.previousTotal,
          totalAmount: result.totalAmount,
          writtenOff: result.writtenOff,
        },
      }),
    }
  )
}
