"use server";

import { db } from "@/lib/db";
import { deleteStoredFile } from "@/lib/storage";

/**
 * Deletes expired status reports and their associated video files.
 * Called by the cleanup cron API route.
 */
export async function cleanupExpiredReports() {
  const now = new Date();

  // Find all expired reports with video files
  const expiredReports = await db.statusReport.findMany({
    where: {
      expiresAt: { lt: now },
    },
    select: {
      id: true,
      videoUrl: true,
      organizationId: true,
    },
  });

  if (expiredReports.length === 0) return { deleted: 0 };

  // videoUrl is /api/protected/files/{orgId}/services/{filename}, which is a
  // storage key already; rebuilding the path by regex both bypassed the driver
  // and quietly deleted nothing whenever the URL shape did not match.
  for (const report of expiredReports) {
    if (report.videoUrl) {
      try {
        await deleteStoredFile(report.videoUrl);
      } catch {
        // File may already be deleted, continue
      }
    }
  }

  // Delete all expired reports from database
  const result = await db.statusReport.deleteMany({
    where: {
      expiresAt: { lt: now },
    },
  });

  return { deleted: result.count };
}
