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
    const now = new Date();
    const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const sixMonthsStart = new Date(now.getFullYear(), now.getMonth() - 5, 1);

    // Users and organisations are tenant roots, so these read directly. Only
    // creation dates come back for the charts -- no names, no emails.
    const [
      totalUsers,
      totalOrganizations,
      recentUserDates,
      recentOrgDates,
      latestOrganizations,
      latestUsers,
    ] = await Promise.all([
      db.user.count(),
      db.organization.count(),
      db.user.findMany({
        where: { createdAt: { gte: sixMonthsStart } },
        select: { createdAt: true },
        take: 10_000,
      }),
      db.organization.findMany({
        where: { createdAt: { gte: lastMonthStart } },
        select: { createdAt: true },
        take: 10_000,
      }),
      db.organization.findMany({
        orderBy: { createdAt: "desc" },
        select: { id: true, name: true, createdAt: true },
        take: 5,
      }),
      db.user.findMany({
        orderBy: { createdAt: "desc" },
        select: { id: true, name: true, email: true, createdAt: true },
        take: 5,
      }),
    ]);

    const sweep = await forEachOrganization("admin-stats", (organizationId) =>
      withTenant(organizationId, async (tx) => {
        const subscription = await tx.subscription.findFirst({
          where: { organizationId },
          select: {
            status: true,
            plan: { select: { name: true, price: true, interval: true } },
          },
        });
        return subscription ? [subscription] : [];
      }),
    );

    const subscriptions = sweep.results.flat();
    const activeSubscriptions = subscriptions.filter((s) => s.status === "active");

    // A workshop whose read threw is not a workshop with no subscription, and
    // reporting it as one would understate revenue silently -- the same shape
    // of wrong this function was already producing. Say so instead.
    const unreadable = sweep.failures.length;

    // An annual plan's price is a year's money; a monthly figure needs a
    // twelfth of it. Extra seats are billed in Stripe and are not included.
    const monthlyRevenue = activeSubscriptions.reduce((sum, sub) => {
      const price = Number(sub.plan.price);
      return sum + (sub.plan.interval === "year" ? price / 12 : price);
    }, 0);

    const tier = (name: string) => {
      const n = name.toLowerCase();
      if (n.includes("large")) return "Large";
      if (n.includes("team")) return "Team";
      if (n.includes("small")) return "Small";
      if (n.includes("starter")) return "Starter";
      return "Other";
    };
    const planCounts: Record<string, number> = {};
    for (const sub of activeSubscriptions) {
      const t = tier(sub.plan.name);
      planCounts[t] = (planCounts[t] ?? 0) + 1;
    }

    const monthLabel = (d: Date) =>
      d.toLocaleString("en-AU", { month: "short", timeZone: "UTC" });
    const signupsByMonth = Array.from({ length: 6 }, (_, i) => {
      const start = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
      const end = new Date(now.getFullYear(), now.getMonth() - 4 + i, 1);
      return {
        name: monthLabel(new Date(Date.UTC(start.getFullYear(), start.getMonth(), 15))),
        users: recentUserDates.filter((u) => u.createdAt >= start && u.createdAt < end).length,
      };
    });

    const DAY = 24 * 60 * 60 * 1000;
    const signupsByWeek = Array.from({ length: 4 }, (_, i) => {
      const end = now.getTime() - (3 - i) * 7 * DAY;
      const start = end - 7 * DAY;
      return {
        name: i === 3 ? "This week" : `${3 - i}w ago`,
        users: recentUserDates.filter(
          (u) => u.createdAt.getTime() > start && u.createdAt.getTime() <= end,
        ).length,
      };
    });

    const inMonth = (d: Date, start: Date, end: Date | null) => d >= start && (!end || d < end);

    return {
      totalUsers,
      totalOrganizations,
      totalActiveSubscriptions: activeSubscriptions.length,
      trialingSubscriptions: subscriptions.filter((s) => s.status === "trialing").length,
      /** Recurring revenue per month from active base plans, annual plans divided by 12. */
      totalRevenue: Math.round(monthlyRevenue * 100) / 100,
      newUsersThisMonth: recentUserDates.filter((u) => inMonth(u.createdAt, thisMonthStart, null)).length,
      newUsersLastMonth: recentUserDates.filter((u) => inMonth(u.createdAt, lastMonthStart, thisMonthStart)).length,
      newOrgsThisMonth: recentOrgDates.filter((o) => inMonth(o.createdAt, thisMonthStart, null)).length,
      newOrgsLastMonth: recentOrgDates.filter((o) => inMonth(o.createdAt, lastMonthStart, thisMonthStart)).length,
      signupsByMonth,
      signupsByWeek,
      planCounts,
      latestOrganizations,
      latestUsers,
      /** Organisations whose subscription could not be read for this figure. */
      unreadableOrganizations: unreadable,
    };
  });
}
