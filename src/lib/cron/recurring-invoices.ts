import { CronJob } from 'cron'
import { db } from '@/lib/db'
import { calculateStoredTotalsExact } from '@/lib/tax'
import { Money } from '@/lib/money'
import { factorFromColumn, moneyFromColumn } from '@/lib/money-prisma'
import { lineTotal } from '@/features/inventory/Lib/partPricing'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'
import { issueInvoiceNumber } from '@/lib/document-numbers'
import { nextRunSkippingMissed, termHasEnded } from '@/lib/recurrence'

/** Every line this job writes carries `job`, so one job can be isolated in a log search. */
const log = logger.child({ job: 'recurring-invoices' })

/** One tick of the job, callable by the timer below or over HTTP (see cron/jobs.ts). */
export async function runRecurringInvoices(): Promise<void> {
  await withJobLease(
    'recurring-invoices',
    async () => {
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
          // A schedule whose term ended before now has no current period, and
          // missed periods are skipped rather than billed, so there is nothing
          // to raise. `endDate` was only ever read *after* an invoice had been
          // created, to decide whether to deactivate -- one invoice too late
          // for a contract entered with both dates in the past.
          if (termHasEnded(ri.endDate, now)) {
            await db.recurringInvoice.update({
              where: { id: ri.id },
              data: { isActive: false },
            })
            log.info('Recurring invoice passed its end date; deactivated without billing', {
              recurringInvoiceId: ri.id,
              organizationId,
              nextRunDate: ri.nextRunDate.toISOString(),
              endDate: ri.endDate?.toISOString(),
            })
            continue
          }

          // A schedule can be far behind because its start date was back-dated
          // -- the form is a plain date input with no minimum. Origo One's
          // decision is to skip the missed periods rather than bill them, so
          // one invoice is raised for the current period and the schedule
          // moves to its next future date. Worth a line in the log either way:
          // somebody entered a date they may not have meant, and the invoices
          // they might have expected are deliberately not coming.
          const behindMs = now.getTime() - ri.nextRunDate.getTime()
          const behindDays = Math.floor(behindMs / (1000 * 60 * 60 * 24))
          if (behindDays > 45) {
            log.warn('Recurring invoice was well behind its schedule; missed periods skipped', {
              recurringInvoiceId: ri.id,
              organizationId,
              frequency: ri.frequency,
              nextRunDate: ri.nextRunDate.toISOString(),
              behindDays,
              note: 'one invoice is raised for the current period, not one per missed period',
            })
          }

          try {
            const invoiceNumber = await issueInvoiceNumber(organizationId)

            // Exact: this runs unattended and the invoice it writes is billed.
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
                      // lineTotal, not hours * rate -- see the action for why.
                      total: lineTotal(l.hours, l.rate),
                      pricingType: l.pricingType || 'hourly',
                    })),
                  },
                },
              })

              // Skipping, not catching up: advancing a single period would
              // leave a back-dated schedule still in the past, due again on
              // the next tick, and again, once an hour until it reached today.
              // Advancing from `ri.nextRunDate` rather than from `now` keeps
              // the schedule's own day of the month.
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
    },
    900000
  )
}

/** Generates invoices from recurring templates every hour */
export function processRecurringInvoices() {
  const job = new CronJob('0 * * * *', runRecurringInvoices)

  job.start()
}
