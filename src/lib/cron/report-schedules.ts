import { CronJob } from "cron";
import { db } from "@/lib/db";
import { renderToBuffer } from "@react-pdf/renderer";
import "@/features/vehicles/Components/invoice-pdf/fonts";
import React from "react";
import { sendOrgMail, getOrgFromAddress } from "@/lib/email";
import { ReportPDF } from "@/features/reports/Components/ReportPDF";
import { SETTING_KEYS } from "@/features/settings/Schema/settingsSchema";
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
} from "@/features/reports/Lib/reportQueries";
import { logger } from "@/lib/logger";
import { withJobLease } from "./job-lease";

/** Every line this job writes carries `job`, so one job can be isolated in a log search. */
const log = logger.child({ job: "report-schedules" });

/** Sum monetary amounts exactly. See the note in reports/Actions/reportActions.ts. */
// --------------- date helpers ---------------

function calculateNextRunDate(current: Date, frequency: string): Date {
  const next = new Date(current);
  switch (frequency) {
    case "daily":
      next.setDate(next.getDate() + 1);
      break;
    case "weekly":
      next.setDate(next.getDate() + 7);
      break;
    case "biweekly":
      next.setDate(next.getDate() + 14);
      break;
    case "monthly":
      next.setMonth(next.getMonth() + 1);
      break;
    case "bimonthly":
      next.setMonth(next.getMonth() + 2);
      break;
    case "quarterly":
      next.setMonth(next.getMonth() + 4);
      break;
    case "semiannually":
      next.setMonth(next.getMonth() + 6);
      break;
    case "yearly":
      next.setFullYear(next.getFullYear() + 1);
      break;
  }
  next.setHours(8, 0, 0, 0);
  return next;
}

function getDateRange(dateRange: string): { start: Date; end: Date } {
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  const start = new Date(end);

  switch (dateRange) {
    case "last1d":
      start.setDate(start.getDate() - 1);
      break;
    case "last7d":
      start.setDate(start.getDate() - 7);
      break;
    case "last14d":
      start.setDate(start.getDate() - 14);
      break;
    case "last30d":
      start.setMonth(start.getMonth() - 1);
      break;
    case "last60d":
      start.setMonth(start.getMonth() - 2);
      break;
    case "last90d":
      start.setMonth(start.getMonth() - 3);
      break;
    case "last6m":
      start.setMonth(start.getMonth() - 6);
      break;
    case "last12m":
      start.setFullYear(start.getFullYear() - 1);
      break;
    case "ytd":
      start.setMonth(0, 1);
      break;
    case "allTime":
      start.setFullYear(2000, 0, 1);
      break;
    default:
      start.setMonth(start.getMonth() - 1);
      break;
  }
  start.setHours(0, 0, 0, 0);
  return { start, end };
}

function formatDateRange(start: Date, end: Date): string {
  const fmt = (d: Date) =>
    d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  return `${fmt(start)} – ${fmt(end)}`;
}

// --------------- internal report fetchers ---------------
// These replicate the logic from reportActions.ts but accept orgId directly

// --------------- process a single schedule ---------------

export async function processOneSchedule(schedule: {
  id: string;
  name: string;
  frequency: string;
  dateRange: string;
  sections: string;
  recipients: string;
  organizationId: string;
  endDate: Date | null;
}) {
  const now = new Date();
  const sections: string[] = JSON.parse(schedule.sections);
  const recipientIds: string[] = JSON.parse(schedule.recipients);
  const { start, end } = getDateRange(schedule.dateRange || "last30d");
  const dateRangeStr = formatDateRange(start, end);

  // Fetch org settings
  const settings = await db.appSetting.findMany({
    where: { organizationId: schedule.organizationId, key: { in: [SETTING_KEYS.CURRENCY_CODE, SETTING_KEYS.CURRENCY_FORMAT, SETTING_KEYS.INVOICE_PRIMARY_COLOR] } },
  });
  const settingsMap: Record<string, string> = {};
  for (const s of settings) settingsMap[s.key] = s.value;
  const currencyCode = settingsMap[SETTING_KEYS.CURRENCY_CODE] || "USD";
  const currencyFormat: "symbol" | "code" = settingsMap[SETTING_KEYS.CURRENCY_FORMAT] === "code" ? "code" : "symbol";
  const primaryColor = settingsMap[SETTING_KEYS.INVOICE_PRIMARY_COLOR] || "#d97706";

  // Fetch report data for selected sections
  const [revenueData, taxData, pastDueData, serviceData, customerData, technicianData, partsData, jobAnalyticsData, retentionData, inventoryData] = await Promise.all([
    sections.includes("revenue") ? queryRevenueReport(schedule.organizationId, start, end) : null,
    sections.includes("tax") ? queryTaxReport(schedule.organizationId, start, end) : null,
    sections.includes("pastDue") ? queryPastDueInvoicesReport(schedule.organizationId) : null,
    sections.includes("services") ? queryServiceReport(schedule.organizationId, start, end) : null,
    sections.includes("customers") ? queryCustomerReport(schedule.organizationId, start, end) : null,
    sections.includes("technicians") ? queryTechnicianReport(schedule.organizationId, start, end) : null,
    sections.includes("parts") ? queryPartsUsageReport(schedule.organizationId, start, end) : null,
    sections.includes("jobAnalytics") ? queryJobAnalyticsReport(schedule.organizationId, start, end) : null,
    sections.includes("retention") ? queryCustomerRetentionReport(schedule.organizationId, start, end) : null,
    sections.includes("inventory") ? queryInventoryReport(schedule.organizationId) : null,
  ]);

  // Generate PDF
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
    inventoryData,
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfBuffer = await renderToBuffer(element as any);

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
  });

  const fromAddress = await getOrgFromAddress(schedule.organizationId);
  const org = await db.organization.findUnique({
    where: { id: schedule.organizationId },
    select: { name: true },
  });

  // Send email to each recipient
  for (const recipient of recipients) {
    try {
      await sendOrgMail(schedule.organizationId, {
        to: recipient.email,
        subject: `${schedule.name} – ${dateRangeStr}`,
        html: `<p>Hi ${recipient.name || ""},</p><p>Please find attached your scheduled business report from <strong>${org?.name || "your organization"}</strong>.</p><p>Report period: ${dateRangeStr}<br/>Frequency: ${schedule.frequency}</p><p>This is an automated report.</p>`,
        from: fromAddress,
        attachments: [
          {
            filename: `report-${now.toISOString().split("T")[0]}.pdf`,
            content: pdfBuffer,
          },
        ],
      });
    } catch (emailErr) {
      log.error("Report email failed", { recipient: recipient.email, err: emailErr });
    }
  }

  // Update schedule
  const nextRunDate = calculateNextRunDate(now, schedule.frequency);
  const shouldDeactivate = schedule.endDate && nextRunDate > schedule.endDate;

  await db.reportSchedule.update({
    where: { id: schedule.id },
    data: {
      lastRunAt: now,
      runCount: { increment: 1 },
      nextRunDate,
      isActive: !shouldDeactivate,
    },
  });

  log.info("Report schedule processed", {
    scheduleId: schedule.id,
    recipients: recipients.length,
  });
}

// --------------- main cron ---------------

export function processReportSchedules() {
  const job = new CronJob("0 * * * *", async () => {
    await withJobLease('report-schedules', async () => {
      const dueSchedules = await db.reportSchedule.findMany({
        where: { isActive: true, nextRunDate: { lte: new Date() } },
      });

      for (const schedule of dueSchedules) {
        try {
          await processOneSchedule(schedule);
        } catch (err) {
          log.error("Report schedule failed", { scheduleId: schedule.id, err });
        }
      }
    }, 1200000)
  });

  job.start();
  log.info("Report schedule processor started", { schedule: "hourly" });
}
