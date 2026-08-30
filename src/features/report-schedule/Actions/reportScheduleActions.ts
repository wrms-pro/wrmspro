"use server";

import { toSafeDate } from "@/lib/invoice-utils";
import { db } from "@/lib/db";
import { withAuth } from "@/lib/with-auth";
import { PermissionAction, PermissionSubject } from "@/lib/permissions";
import { revalidatePath } from "next/cache";
import { demoGuard } from "@/lib/demo";
import {
  createReportScheduleSchema,
  updateReportScheduleSchema,
} from "../Schema/reportScheduleSchema";

function calculateNextRunDate(from: Date, frequency: string): Date {
  const next = new Date(from);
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
  // Set to 8:00 AM
  next.setHours(8, 0, 0, 0);
  return next;
}

export async function getReportSchedules() {
  return withAuth(
    async ({ organizationId }) => {
      const schedules = await db.reportSchedule.findMany({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
      });

      return schedules.map((s) => ({
        ...s,
        sections: JSON.parse(s.sections) as string[],
        recipients: JSON.parse(s.recipients) as string[],
      }));
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.REPORTS },
      ],
    },
  );
}

export async function getOrgMembers() {
  return withAuth(
    async ({ organizationId }) => {
      const members = await db.organizationMember.findMany({
        where: { organizationId },
        select: {
          user: { select: { id: true, name: true, email: true } },
        },
      });
      return members.map((m) => m.user);
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.REPORTS },
      ],
    },
  );
}

/**
 * Refuse recipients who are not in this workshop.
 *
 * The picker only offers members (see getOrgMembers), but the action is an
 * endpoint and the schema accepts any array of strings. Without this, a
 * schedule could be pointed at a user id from another organisation, and the
 * cron would email them this workshop's revenue, tax and past-due figures every
 * week. The cron scopes its own lookup too; this exists so the mistake is
 * refused when it is made rather than silently producing a schedule that sends
 * to fewer people than it lists.
 */
async function assertRecipientsAreMembers(
  organizationId: string,
  recipientIds: string[],
): Promise<void> {
  const members = await db.organizationMember.findMany({
    where: { organizationId, userId: { in: recipientIds } },
    select: { userId: true },
  });
  const known = new Set(members.map((m) => m.userId));
  const strangers = recipientIds.filter((id) => !known.has(id));
  if (strangers.length > 0) {
    throw new Error("Reports can only be sent to members of this workshop");
  }
}

export async function createReportSchedule(input: unknown) {
  return withAuth(
    async ({ organizationId, userId }) => {
      const data = createReportScheduleSchema.parse(input);
      await assertRecipientsAreMembers(organizationId, data.recipients);
      const nextRunDate = calculateNextRunDate(new Date(), data.frequency);

      const schedule = await db.reportSchedule.create({
        data: {
          name: data.name || "Scheduled Report",
          frequency: data.frequency,
          dateRange: data.dateRange || "last30d",
          sections: JSON.stringify(data.sections),
          recipients: JSON.stringify(data.recipients),
          nextRunDate,
          endDate: toSafeDate(data.endDate) ?? null,
          organizationId,
          createdById: userId,
        },
      });

      revalidatePath("/settings/report-schedule");
      return schedule;
    },
    {
      requiredPermissions: [
        {
          action: PermissionAction.CREATE,
          subject: PermissionSubject.REPORTS,
        },
      ],
    },
  );
}

export async function updateReportSchedule(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = updateReportScheduleSchema.parse(input);
      await assertRecipientsAreMembers(organizationId, data.recipients);

      const existing = await db.reportSchedule.findFirst({
        where: { id: data.id, organizationId },
      });
      if (!existing) throw new Error("Schedule not found");

      const frequencyChanged = data.frequency !== existing.frequency;
      const nextRunDate = frequencyChanged
        ? calculateNextRunDate(new Date(), data.frequency)
        : existing.nextRunDate;

      const schedule = await db.reportSchedule.update({
        where: { id: data.id },
        data: {
          name: data.name || "Scheduled Report",
          frequency: data.frequency,
          dateRange: data.dateRange || "last30d",
          sections: JSON.stringify(data.sections),
          recipients: JSON.stringify(data.recipients),
          nextRunDate,
          endDate: toSafeDate(data.endDate) ?? null,
          isActive: data.isActive ?? existing.isActive,
        },
      });

      revalidatePath("/settings/report-schedule");
      return schedule;
    },
    {
      requiredPermissions: [
        {
          action: PermissionAction.UPDATE,
          subject: PermissionSubject.REPORTS,
        },
      ],
    },
  );
}

export async function deleteReportSchedule(id: string) {
  return withAuth(
    async ({ organizationId }) => {
      const existing = await db.reportSchedule.findFirst({
        where: { id, organizationId },
      });
      if (!existing) throw new Error("Schedule not found");

      await db.reportSchedule.delete({ where: { id } });

      revalidatePath("/settings/report-schedule");
      return { deleted: true };
    },
    {
      requiredPermissions: [
        {
          action: PermissionAction.DELETE,
          subject: PermissionSubject.REPORTS,
        },
      ],
    },
  );
}

export async function sendReportNow(id: string) {
  return withAuth(
    async ({ organizationId }) => {
      // Renders the report and emails it to the schedule's recipients, so it
      // is exactly what demo mode blocks. The coverage sweep missed it because
      // it reaches email through processOneSchedule rather than a named helper.
      demoGuard();

      const schedule = await db.reportSchedule.findFirst({
        where: { id, organizationId },
      });
      if (!schedule) throw new Error("Schedule not found");

      // Dynamically import and run the cron's processing logic for this single schedule
      const { processOneSchedule } = await import("@/lib/cron/report-schedules");
      await processOneSchedule(schedule);

      revalidatePath("/settings/report-schedule");
      return { sent: true };
    },
    {
      requiredPermissions: [
        {
          action: PermissionAction.UPDATE,
          subject: PermissionSubject.REPORTS,
        },
      ],
    },
  );
}

export async function toggleReportSchedule(id: string) {
  return withAuth(
    async ({ organizationId }) => {
      const existing = await db.reportSchedule.findFirst({
        where: { id, organizationId },
      });
      if (!existing) throw new Error("Schedule not found");

      const isActive = !existing.isActive;
      const nextRunDate = isActive
        ? calculateNextRunDate(new Date(), existing.frequency)
        : existing.nextRunDate;

      const schedule = await db.reportSchedule.update({
        where: { id },
        data: { isActive, nextRunDate },
      });

      revalidatePath("/settings/report-schedule");
      return schedule;
    },
    {
      requiredPermissions: [
        {
          action: PermissionAction.UPDATE,
          subject: PermissionSubject.REPORTS,
        },
      ],
    },
  );
}
