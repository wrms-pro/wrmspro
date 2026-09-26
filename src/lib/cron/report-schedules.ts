import { CronJob } from 'cron'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { forEachOrganization } from './for-each-organization'
import React from 'react'
import { sendOrgMail, getOrgFromAddress } from '@/lib/email'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import {
  queryCustomerReport,
  queryCustomerRetentionReport,
  queryInventoryReport,
  queryJobAnalyticsReport,
  queryPartsUsageReport,
  queryPastDueInvoicesReport,
  queryRevenueReport,
  queryServiceReport,
  queryTaxReport,
  queryTechnicianReport,
} from '@/features/reports/Lib/reportQueries'
import { logger } from '@/lib/logger'
import { withJobLease } from './job-lease'
import { nextRunAfter } from '@/lib/recurrence'
import { addMonths } from '@/lib/recurrence'
import { serialiseDecimals } from '@/lib/serialise-decimals'

/** Every line this job writes carries `job`, so one job can be isolated in a log search. */
const log = logger.child({ job: 'report-schedules' })

/** Sum monetary amounts exactly. See the note in reports/Actions/reportActions.ts. */
// --------------- date helpers ---------------

/**
 * The period a scheduled report covers.
 *
 * The `*d` ranges count days and the `*m` ranges count months. That sounds
 * obvious; `last30d` used to be `setMonth(getMonth() - 1)`, which is a month
 * rather than thirty days and overflows besides. Across the month-ends of one
 * year it produced windows of 29, 31 and 32 days and never 30 -- so a report
 * labelled "last 30 days" could show 32 days of revenue, which somebody reads
 * as a month's trading.
 *
 * Both ends are inclusive, so a 30-day window starts 29 days before the end.
 */
const RANGE_DAYS: Record<string, number> = {
  last1d: 1,
  last7d: 7,
  last14d: 14,
  last30d: 30,
  last60d: 60,
  last90d: 90,
}

const RANGE_MONTHS: Record<string, number> = {
  last6m: 6,
  last12m: 12,
}

/** Exported for the window-length test; nothing else calls it. */
export function getDateRange(dateRange: string): { start: Date; end: Date } {
  const end = new Date()
  end.setHours(23, 59, 59, 999)

  let start = new Date(end)
  const days = RANGE_DAYS[dateRange]
  const months = RANGE_MONTHS[dateRange]

  if (days !== undefined) {
    // Inclusive of both ends: a 30-day window starts 29 days back.
    start.setDate(start.getDate() - (days - 1))
  } else if (months !== undefined) {
    start = addMonths(start, -months)
  } else if (dateRange === 'ytd') {
    start.setMonth(0, 1)
  } else if (dateRange === 'allTime') {
    start.setFullYear(2000, 0, 1)
  } else {
    // Unchanged default: the previous month.
    start = addMonths(start, -1)
  }

  start.setHours(0, 0, 0, 0)
  return { start, end }
}

function formatDateRange(start: Date, end: Date): string {
  const fmt = (d: Date) =>
    d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  return `${fmt(start)} – ${fmt(end)}`
}

// --------------- internal report fetchers ---------------
// These replicate the logic from reportActions.ts but accept orgId directly

// --------------- process a single schedule ---------------

export async function processOneSchedule(schedule: {
  id: string
  name: string
  frequency: string
  dateRange: string
  sections: string
  recipients: string
  organizationId: string
  endDate: Date | null
}) {
  const now = new Date()
  const sections: string[] = JSON.parse(schedule.sections)
  const recipientIds: string[] = JSON.parse(schedule.recipients)
  const { start, end } = getDateRange(schedule.dateRange || 'last30d')
  const dateRangeStr = formatDateRange(start, end)

  // Fetch org settings
  const settings = await withTenant(schedule.organizationId, (tx) =>
    tx.appSetting.findMany({
      where: {
        organizationId: schedule.organizationId,
        key: {
          in: [
            SETTING_KEYS.CURRENCY_CODE,
            SETTING_KEYS.CURRENCY_FORMAT,
            SETTING_KEYS.INVOICE_PRIMARY_COLOR,
          ],
        },
      },
    })
  )
  const settingsMap: Record<string, string> = {}
  for (const s of settings) settingsMap[s.key] = s.value
  const currencyCode = settingsMap[SETTING_KEYS.CURRENCY_CODE] || 'AUD'
  const currencyFormat: 'symbol' | 'code' =
    settingsMap[SETTING_KEYS.CURRENCY_FORMAT] === 'code' ? 'code' : 'symbol'
  const primaryColor = settingsMap[SETTING_KEYS.INVOICE_PRIMARY_COLOR] || '#d97706'

  // Fetch report data for selected sections
  const [
    revenueData,
    taxData,
    pastDueData,
    serviceData,
    customerData,
    technicianData,
    partsData,
    jobAnalyticsData,
    retentionData,
    inventoryData,
  ] = await Promise.all([
    sections.includes('revenue') ? queryRevenueReport(schedule.organizationId, start, end) : null,
    sections.includes('tax') ? queryTaxReport(schedule.organizationId, start, end) : null,
    sections.includes('pastDue') ? queryPastDueInvoicesReport(schedule.organizationId) : null,
    sections.includes('services') ? queryServiceReport(schedule.organizationId, start, end) : null,
    sections.includes('customers')
      ? queryCustomerReport(schedule.organizationId, start, end)
      : null,
    sections.includes('technicians')
      ? queryTechnicianReport(schedule.organizationId, start, end)
      : null,
    sections.includes('parts') ? queryPartsUsageReport(schedule.organizationId, start, end) : null,
    sections.includes('jobAnalytics')
      ? queryJobAnalyticsReport(schedule.organizationId, start, end)
      : null,
    sections.includes('retention')
      ? queryCustomerRetentionReport(schedule.organizationId, start, end)
      : null,
    sections.includes('inventory') ? queryInventoryReport(schedule.organizationId) : null,
  ])

  // Generate PDF
  // Loaded on the tick, not at boot: this module is imported from
  // instrumentation.ts on every cold start, and @react-pdf/renderer with
  // the report component behind it was the heaviest thing on that path.
  const [{ renderToBuffer }, { ReportPDF }] = await Promise.all([
    import('@react-pdf/renderer'),
    import('@/features/reports/Components/ReportPDF'),
  ])
  await import('@/features/vehicles/Components/invoice-pdf/fonts')
  const element = React.createElement(ReportPDF, {
    dateRange: dateRangeStr,
    currencyCode,
    currencyFormat,
    primaryColor,
    labels: {},
    revenueData,
    taxData,
    pastDueData,
    serviceData,
    customerData,
    technicianData,
    partsData,
    jobAnalyticsData,
    retentionData,
    inventoryData: serialiseDecimals(inventoryData),
  })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfBuffer = await renderToBuffer(element as any)

  // Resolve recipient emails.
  //
  // Scoped to this workshop's members. The ids come from a stored schedule and
  // are not re-checked when it runs, so an id that has since left -- or that
  // never belonged here at all, since createReportSchedule does not validate
  // the list -- would otherwise be emailed a PDF of this workshop's revenue,
  // tax and past-due figures. The picker only ever offers members
  // (getOrgMembers); this makes the send agree with it.
  const recipients = await db.user.findMany({
    where: {
      id: { in: recipientIds },
      organizationMembers: { some: { organizationId: schedule.organizationId } },
    },
    select: { name: true, email: true },
  })

  const fromAddress = await getOrgFromAddress(schedule.organizationId)
  const org = await db.organization.findUnique({
    where: { id: schedule.organizationId },
    select: { name: true },
  })

  // Send email to each recipient
  for (const recipient of recipients) {
    try {
      await sendOrgMail(schedule.organizationId, {
        to: recipient.email,
        subject: `${schedule.name} – ${dateRangeStr}`,
        html: `<p>Hi ${recipient.name || ''},</p><p>Please find attached your scheduled business report from <strong>${org?.name || 'your organization'}</strong>.</p><p>Report period: ${dateRangeStr}<br/>Frequency: ${schedule.frequency}</p><p>This is an automated report.</p>`,
        from: fromAddress,
        attachments: [
          {
            filename: `report-${now.toISOString().split('T')[0]}.pdf`,
            content: pdfBuffer,
          },
        ],
      })
    } catch (emailErr) {
      log.error('Report email failed', { recipient: recipient.email, err: emailErr })
    }
  }

  // Update schedule
  const nextRunDate = nextRunAfter(now, schedule.frequency)
  const shouldDeactivate = schedule.endDate && nextRunDate > schedule.endDate

  // Not wrapped around the render and the send above it: this job builds a PDF
  // and hands it to a mail provider, and a transaction held open across either
  // is what `check:network-in-tx` refuses.
  await withTenant(schedule.organizationId, (tx) =>
    tx.reportSchedule.update({
      where: { id: schedule.id },
      data: {
        lastRunAt: now,
        runCount: { increment: 1 },
        nextRunDate,
        isActive: !shouldDeactivate,
      },
    })
  )

  log.info('Report schedule processed', {
    scheduleId: schedule.id,
    recipients: recipients.length,
  })
}

// --------------- main cron ---------------

/** One tick of the job, callable by the timer below or over HTTP (see cron/jobs.ts). */
export async function runReportSchedules(): Promise<void> {
  await withJobLease(
    'report-schedules',
    async () => {
      // One workshop at a time. ADR-014 class 3, resolved by iterating rather
      // than by an exempt connection -- see `for-each-organization.ts`.
      //
      // The per-schedule try/catch stays: a workshop can have several reports
      // due in the same hour, and one that fails must not take its siblings
      // with it. The iterator's own catch is the layer above that.
      await forEachOrganization('report-schedules', async (organizationId) => {
        const dueSchedules = await withTenant(organizationId, (tx) =>
          tx.reportSchedule.findMany({
            where: { organizationId, isActive: true, nextRunDate: { lte: new Date() } },
          })
        )

        for (const schedule of dueSchedules) {
          try {
            await processOneSchedule(schedule)
          } catch (err) {
            log.error('Report schedule failed', { scheduleId: schedule.id, err })
          }
        }
      })
    },
    1200000
  )
}

export function processReportSchedules() {
  const job = new CronJob('0 * * * *', runReportSchedules)

  job.start()
  log.info('Report schedule processor started', { schedule: 'hourly' })
}
