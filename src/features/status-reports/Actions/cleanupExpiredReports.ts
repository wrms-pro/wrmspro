// Not a server action. This file carried "use server", which made an
// exported function that deletes every expired report across every workshop
// callable by any browser that could guess its action id. It is only ever
// called from the two cron routes, both behind CRON_SECRET.

import { withTenant } from "@/lib/tenant-db";
import { forEachOrganization } from "@/lib/cron/for-each-organization";
import { deleteStoredFile } from "@/lib/storage";

/**
 * Deletes expired status reports and their associated video files.
 * Called by the cleanup cron API routes, which authenticate the caller.
 */
export async function cleanupExpiredReports() {
  const now = new Date();

  // One workshop at a time. ADR-014 class 3, resolved by iterating rather than
  // by an exempt connection -- see `lib/cron/for-each-organization.ts`.
  const sweep = await forEachOrganization('cleanup-expired-reports', (organizationId) =>
    withTenant(organizationId, (tx) =>
      tx.statusReport.findMany({
        where: { organizationId, expiresAt: { lt: now } },
        select: { id: true, videoUrl: true, organizationId: true },
      })
    )
  );
  const expiredReports = sweep.results.flat();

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

  // Deleted by id rather than by the expiry predicate again.
  //
  // The two used to be separate queries over the same condition, so a report
  // that expired in the seconds between them was deleted here without its
  // video file ever being removed -- an orphan on disk nothing would ever
  // look for again. Deleting exactly what was read closes that.
  const byOrganization = new Map<string, string[]>();
  for (const report of expiredReports) {
    if (!report.organizationId) continue;
    const ids = byOrganization.get(report.organizationId) ?? [];
    ids.push(report.id);
    byOrganization.set(report.organizationId, ids);
  }

  let deleted = 0;
  for (const [organizationId, ids] of byOrganization) {
    const result = await withTenant(organizationId, (tx) =>
      tx.statusReport.deleteMany({ where: { organizationId, id: { in: ids } } })
    );
    deleted += result.count;
  }

  return { deleted };
}
