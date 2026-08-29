"use server";

import { db } from "@/lib/db";
import { withAuth } from "@/lib/with-auth";
import { PermissionAction, PermissionSubject } from "@/lib/permissions";
import { deleteStoredFile } from "@/lib/storage";

export async function deleteStatusReport(statusReportId: string) {
  return withAuth(
    async ({ organizationId }) => {
      const report = await db.statusReport.findFirst({
        where: { id: statusReportId, organizationId },
        select: { id: true, videoUrl: true, organizationId: true },
      });

      if (!report) throw new Error("Status report not found");

      // videoUrl already encodes the organisation, category and filename, so
      // it is a storage key rather than something to rebuild by regex. Going
      // through the driver also means the delete keeps working off local disk,
      // and a legacy /uploads path still resolves instead of silently missing.
      if (report.videoUrl) {
        try {
          await deleteStoredFile(report.videoUrl);
        } catch {
          // File may already be deleted
        }
      }

      await db.statusReport.delete({ where: { id: report.id } });

      return { deleted: true, statusReportId };
    },
    {
      requiredPermissions: [
        { action: PermissionAction.DELETE, subject: PermissionSubject.SERVICES },
      ],
      audit: ({ result }) => ({
        action: "statusReport.delete",
        entity: "StatusReport",
        entityId: result.statusReportId,
        details: { key: "statusReport_delete" },
      }),
    }
  );
}
