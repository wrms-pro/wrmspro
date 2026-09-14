import type { AuditEvent } from "./audit";
import { logAuditAfterResponse } from "./audit";
import { unstable_rethrow } from "next/navigation";
import { getCachedSession } from "./cached-session";
import { db } from "./db";
import { logger } from "./logger";
import { getRequestMeta, type ActionResult } from "./with-auth";

const log = logger.child({ component: "with-super-admin" });

type SuperAdminContext = {
  userId: string;
};

type SuperAdminOptions<T> = {
  /**
   * What to record once the action succeeds.
   *
   * These events carry no organisation: they are platform-level, and a
   * super admin acts across tenants rather than inside one. `logAudit` stores
   * an empty organisationId as NULL, which is what a platform event is.
   */
  audit?: (args: { ctx: SuperAdminContext; result: T }) => AuditEvent;
};

export async function withSuperAdmin<T>(
  action: (ctx: SuperAdminContext) => Promise<T>,
  options: SuperAdminOptions<T> = {},
): Promise<ActionResult<T>> {
  try {
    const session = await getCachedSession();

    if (!session?.user?.id) {
      return { success: false, error: "Unauthorized" };
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: { isSuperAdmin: true },
    });

    if (!user?.isSuperAdmin) {
      return { success: false, error: "Forbidden" };
    }

    const ctx = { userId: session.user.id };
    const data = await action(ctx);

    if (options.audit) {
      // Same shape as withAuth: after the response, and never able to fail the
      // action it is recording.
      getRequestMeta()
        .then((meta) => {
          const event = options.audit?.({ ctx, result: data });
          if (event?.action) {
            logAuditAfterResponse(
              { userId: ctx.userId, organizationId: "" },
              { ...event, ip: event.ip ?? meta.ip, userAgent: event.userAgent ?? meta.userAgent },
            );
          }
        })
        .catch(() => {
          // getRequestMeta's, not the audit write's: failing to read the IP
          // must not fail the action.
        });
    }

    return { success: true, data };
  } catch (error) {
    // Next's own control flow (redirects, prerender bail-outs) passes through.
    unstable_rethrow(error);
    const message =
      error instanceof Error ? error.message : "An unexpected error occurred";
    log.error("Super admin action failed", { reason: message });
    return { success: false, error: message };
  }
}
