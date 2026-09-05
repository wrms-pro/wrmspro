"use server";

import { withSuperAdmin } from "@/lib/with-super-admin";
import { db } from "@/lib/db";
import { forEachOrganization } from "@/lib/cron/for-each-organization";
import { withTenant } from "@/lib/tenant-db";

/**
 * Platform totals for the super-admin panel.
 *
 * ## Two kinds of count, and only one of them was safe
 *
 * `users` and `organizations` are tenant roots: no organizationId, no policy,
 * countable without declaring anything. Those are unchanged.
 *
 * `subscriptions` is policied, and that is where this was quietly broken.
 * `db.subscription.count()` with no tenant declared matches no rows under
 * row-level security -- and `count` does not fail on that, it returns zero. So
 * the admin panel would have reported **zero active subscriptions and zero
 * revenue**, on a platform with paying customers, with nothing anywhere saying
 * why. A dashboard that is wrong is worse than one that is down.
 *
 * It was filed as "platform-wide totals, cross-tenant on purpose", which is
 * true of the intent and says nothing about whether the policies would let the
 * query through. That distinction is what the exception list kept losing.
 *
 * ## Why iterating, rather than an exemption
 *
 * The same answer as every other sweep (ADR-014 class 3): no unpoliced
 * connection exists in this product, and adding one for a dashboard would be a
 * poor first exception. This runs when a super-admin opens a page, not on a
 * timer, so N indexed lookups is a cost nobody will notice at the scale where
 * the numbers matter.
 */
export async function getAdminStats() {
  return withSuperAdmin(async () => {
    const [totalUsers, totalOrganizations] = await Promise.all([
      db.user.count(),
      db.organization.count(),
    ]);

    const sweep = await forEachOrganization("admin-stats", (organizationId) =>
      withTenant(organizationId, async (tx) => {
        const active = await tx.subscription.findMany({
          where: { organizationId, status: "active" },
          select: { plan: { select: { price: true } } },
        });
        return active;
      }),
    );

    const activeSubscriptions = sweep.results.flat();

    // A workshop whose read threw is not a workshop with no subscription, and
    // reporting it as one would understate revenue silently -- the same shape
    // of wrong this function was already producing. Say so instead.
    const unreadable = sweep.failures.length;

    return {
      totalUsers,
      totalOrganizations,
      totalActiveSubscriptions: activeSubscriptions.length,
      totalRevenue: activeSubscriptions.reduce(
        (sum, sub) => sum + Number(sub.plan.price),
        0,
      ),
      /** Organisations whose subscription could not be read for this figure. */
      unreadableOrganizations: unreadable,
    };
  });
}
