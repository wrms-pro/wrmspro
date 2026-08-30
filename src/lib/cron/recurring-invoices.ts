import { CronJob } from 'cron'
import { db } from '@/lib/db'
import { calculateStoredTotalsExact } from '@/lib/tax'
import { Money } from '@/lib/money'
import { lineTotal } from '@/features/inventory/Lib/partPricing'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'
import { issueInvoiceNumber } from '@/lib/document-numbers'
import { nextRunAfter } from '@/lib/recurrence'

/** Every line this job writes carries `job`, so one job can be isolated in a log search. */
const log = logger.child({ job: 'recurring-invoices' })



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

          // A schedule whose next run is long past raises one invoice per tick
          // until it catches up, and this job ticks hourly. That happens when
          // a workshop enters a start date in the past -- nothing prevents it,
          // and a two-year-old date means roughly twenty-four real invoices a
          // day until the counter reaches today.
          //
          // Whether a back-dated contract should raise every missed invoice or
          // simply start now is a billing decision, so this reports rather than
          // decides. The report scheduler beside it made the other choice: it
          // advances from `now` and skips what was missed.
          const behindMs = now.getTime() - ri.nextRunDate.getTime()
          const behindDays = Math.floor(behindMs / (1000 * 60 * 60 * 24))
          if (behindDays > 45) {
            log.warn('Recurring invoice is running well behind its schedule', {
              recurringInvoiceId: ri.id,
              organizationId,
              frequency: ri.frequency,
              nextRunDate: ri.nextRunDate.toISOString(),
              behindDays,
              note: 'one invoice is raised per hourly tick until it catches up',
            })
          }

          try {
            const invoiceNumber = await issueInvoiceNumber(organizationId)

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

              const nextRunDate = nextRunAfter(ri.nextRunDate, ri.frequency)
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
