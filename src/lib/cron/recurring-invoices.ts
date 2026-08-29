import { CronJob } from 'cron'
import { db } from '@/lib/db'
import { resolveInvoicePrefix } from '@/lib/invoice-utils'
import { calculateStoredTotalsExact } from '@/lib/tax'
import { Money } from '@/lib/money'
import { lineTotal } from '@/features/inventory/Lib/partPricing'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'

/** Every line this job writes carries `job`, so one job can be isolated in a log search. */
const log = logger.child({ job: 'recurring-invoices' })

function calculateNextRunDate(current: Date, frequency: string): Date {
  const next = new Date(current)
  switch (frequency) {
    case 'weekly':
      next.setDate(next.getDate() + 7)
      break
    case 'biweekly':
      next.setDate(next.getDate() + 14)
      break
    case 'monthly':
      next.setMonth(next.getMonth() + 1)
      break
    case 'quarterly':
      next.setMonth(next.getMonth() + 3)
      break
    case 'yearly':
      next.setFullYear(next.getFullYear() + 1)
      break
  }
  return next
}

async function generateInvoiceNumber(organizationId: string): Promise<string> {
  const settings = await db.appSetting.findMany({
    where: { organizationId, key: { in: ['workshop.invoicePrefix', 'workshop.invoiceStartNumber'] } },
  })

  const settingsMap: Record<string, string> = {}
  for (const s of settings) settingsMap[s.key] = s.value

  const prefix = resolveInvoicePrefix(settingsMap['workshop.invoicePrefix'] ?? '{year}-')
  const startNumber = parseInt(settingsMap['workshop.invoiceStartNumber'] || '0', 10)

  const lastRecord = await db.serviceRecord.findFirst({
    where: { organizationId },
    orderBy: { createdAt: 'desc' },
    select: { invoiceNumber: true },
  })

  let nextNum = startNumber || 1001
  if (lastRecord?.invoiceNumber) {
    const match = lastRecord.invoiceNumber.match(/(\d+)$/)
    if (match) {
      const lastNum = parseInt(match[1], 10) + 1
      nextNum = Math.max(nextNum, lastNum)
    }
  }

  return `${prefix}${nextNum}`
}

/** Generates invoices from recurring templates every hour */
export function processRecurringInvoices() {
  const job = new CronJob('0 * * * *', async () => {
    await withJobLease('recurring-invoices', async () => {
      try {
        const now = new Date()

        const dueInvoices = await db.recurringInvoice.findMany({
          where: { isActive: true, nextRunDate: { lte: now } },
          include: {
            templateParts: true,
            templateLabor: true,
            vehicle: { select: { organizationId: true } },
          },
        })

        let processed = 0

        for (const ri of dueInvoices) {
          const organizationId = ri.vehicle.organizationId
          if (!organizationId) continue

          try {
            const invoiceNumber = await generateInvoiceNumber(organizationId)

            // Exact: this runs unattended and the invoice it writes is billed.
            const subtotalMoney = Money.sum([
              Money.fromNumber(ri.cost),
              ...ri.templateParts.map((p) => Money.fromNumber(p.unitPrice).multiply(p.quantity)),
              ...ri.templateLabor.map((l) => Money.fromNumber(l.rate).multiply(l.hours)),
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

            await db.$transaction(async (tx) => {
              await tx.serviceRecord.create({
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
                      name: p.name, partNumber: p.partNumber,
                      quantity: p.quantity, unitPrice: p.unitPrice, total: lineTotal(p.quantity, p.unitPrice),
                    })),
                  },
                  laborItems: {
                    create: ri.templateLabor.map((l) => ({
                      description: l.description, hours: l.hours, rate: l.rate,
                      // lineTotal, not hours * rate -- see the action for why.
                      total: lineTotal(l.hours, l.rate), pricingType: l.pricingType || "hourly",
                    })),
                  },
                },
              })

              const nextRunDate = calculateNextRunDate(ri.nextRunDate, ri.frequency)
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
            })

            processed++
          } catch (error) {
            log.error('Recurring invoice failed', { recurringInvoiceId: ri.id, err: error })
          }
        }

        if (processed > 0) {
          log.info('Recurring invoices processed', { processed })
        }
      } catch (error) {
        log.error('Recurring invoice sweep failed', { err: error })
      }
    }, 900000)
  })

  job.start()
}
