import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getCachedMembership } from "@/lib/cached-session";
import { canManageBilling } from "@/lib/permissions";
import { withTenant } from "@/lib/tenant-db";
import { planAndIntervalForPriceId, planForPriceId, planRecordFor, priceIdForPlan } from "@/lib/subscription-plans";
import { getStripeClient, getStripeConfig } from "@/lib/stripe-config";
import { isDemoMode } from "@/lib/demo";
import { apiError } from "@/lib/api-error";
import { showableStripeError } from "@/lib/stripe-errors";

export async function POST(request: Request) {
  try {
    if (isDemoMode) {
      return NextResponse.json({ error: "This action is disabled on the demo." }, { status: 403 });
    }

    const session = await auth.api.getSession({ headers: new Headers(await headers()) });
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // The organisation the user is acting in: the `active-org-id` cookie
    // first, then a deterministic fallback. This was `findFirst` by userId
    // alone with no orderBy, so a user who belongs to more than one workshop
    // got whichever membership the planner happened to yield -- on these
    // routes, a card charged against the wrong workshop's subscription.
    const membership = await getCachedMembership(session.user.id);

    if (!membership?.organizationId) {
      return NextResponse.json(
        { error: "No organization found" },
        { status: 400 },
      );
    }

    // Billing is an owner's decision, not any member's. See canManageBilling.
    if (!canManageBilling(membership)) {
      return NextResponse.json(
        { error: "Only an owner or admin can manage billing" },
        { status: 403 },
      );
    }

    const body = await request.json();
    const plan = body.plan as string;
    const prorationDate = body.prorationDate as number | undefined;

    /**
     * The top tier is keyed `large` and labelled "Enterprise".
     *
     * The rename reached the implementation below -- it resolves
     * `config.largePriceId` -- and stopped at this guard, which still demanded
     * the old key. So the endpoint rejected the only name a current client
     * would send and accepted one that no longer exists in PLAN_FEATURES.
     *
     * Both are accepted rather than swapping one for the other: nothing in
     * this repository calls this route, which means any caller is outside it
     * and would break on a straight rename. `enterprise` is a legacy alias
     * and can go once the callers are known.
     */
    if (plan !== "large" && plan !== "enterprise") {
      return NextResponse.json(
        { error: "Can only upgrade to the large plan" },
        { status: 400 },
      );
    }

    const subscription = await withTenant(membership.organizationId, (tx) =>
      tx.subscription.findUnique({
        where: { organizationId: membership.organizationId },
        include: { plan: true },
      }),
    );

    if (!subscription?.stripeSubscriptionId) {
      return NextResponse.json(
        { error: "No active subscription found" },
        { status: 400 },
      );
    }

    if (subscription.status !== "active") {
      return NextResponse.json(
        { error: "Subscription is not active" },
        { status: 400 },
      );
    }

    const config = await getStripeConfig();
    const stripe = await getStripeClient();

    // Retrieve the current subscription to get the item ID
    const stripeSubscription = await stripe.subscriptions.retrieve(
      subscription.stripeSubscriptionId,
    );

    // The plan's item, not whichever comes first: extra seats are an item too.
    const currentItem =
      stripeSubscription.items.data.find((item) => planForPriceId(item.price?.id, config)) ??
      stripeSubscription.items.data[0];
    if (!currentItem) {
      return NextResponse.json(
        { error: "No subscription item found" },
        { status: 400 },
      );
    }

    // The upgrade keeps the billing period. It always used the monthly Large
    // price, so a workshop on an annual plan was moved to monthly billing.
    const interval =
      planAndIntervalForPriceId(currentItem.price?.id, config)?.interval ??
      (currentItem.price?.recurring?.interval === "year" ? "year" : "month");
    const newPriceId = priceIdForPlan("large", config, interval);

    if (!newPriceId) {
      return NextResponse.json(
        { error: "Large plan price ID not configured" },
        { status: 500 },
      );
    }

    // Update the subscription with the new price, prorating immediately.
    // Pass the same proration_date used in the preview so the charged
    // amount matches exactly what the user saw.
    const updated = await stripe.subscriptions.update(
      subscription.stripeSubscriptionId,
      {
        items: [
          {
            id: currentItem.id,
            price: newPriceId,
          },
        ],
        proration_behavior: "always_invoice",
        ...(prorationDate ? { proration_date: prorationDate } : {}),
        metadata: {
          plan: "large",
          organizationId: membership.organizationId,
        },
      },
    );

    // Update local DB. The record is named "Large": features are read from
    // the plan name, and this used to create it as "Enterprise", which
    // matches no plan -- the upgrade was charged and the free plan given.
    const subscriptionPlan = await planRecordFor("large", config, interval);

    const updatedItem = updated.items.data[0];

    // Both writes together. Stripe has already charged by this point, so the
    // record of what was bought and the licence plan that unlocks it must land
    // as one thing -- a subscription row saying "enterprise" beside a
    // `license.plan` setting still saying "pro" is a customer who has paid for
    // features the app will not give them.
    await withTenant(membership.organizationId, async (tx) => {
      await tx.subscription.update({
        where: { organizationId: membership.organizationId },
        data: {
          planId: subscriptionPlan.id,
          status: "active",
          currentPeriodStart: updatedItem?.current_period_start
            ? new Date(updatedItem.current_period_start * 1000)
            : undefined,
          currentPeriodEnd: updatedItem?.current_period_end
            ? new Date(updatedItem.current_period_end * 1000)
            : undefined,
          cancelAtPeriodEnd: false,
        },
      });

      // Update the license plan
      await tx.appSetting.upsert({
        where: {
          organizationId_key: {
            organizationId: membership.organizationId,
            key: "license.plan",
          },
        },
        create: {
          organizationId: membership.organizationId,
          key: "license.plan",
          value: "large",
          userId: session.user.id,
        },
        update: { value: "large" },
      });
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError(showableStripeError(error), {
      fallback: "Upgrade failed",
      context: { route: "subscription/upgrade" },
    });
  }
}
