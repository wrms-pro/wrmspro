import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getCachedMembership } from "@/lib/cached-session";
import { canManageBilling } from "@/lib/permissions";
import { getStripeClient, getStripeConfig } from "@/lib/stripe-config";
import { isDemoMode } from "@/lib/demo";
import { apiError } from "@/lib/api-error";
import { showableStripeError } from "@/lib/stripe-errors";
import { TRIAL_DAYS } from "@/lib/features";

const VALID_PLANS = ["starter", "small", "team", "large"] as const;
type ValidPlan = (typeof VALID_PLANS)[number];

function getPriceId(plan: ValidPlan, config: Awaited<ReturnType<typeof getStripeConfig>>): string {
  switch (plan) {
    case "starter": return config.starterPriceId;
    case "small":   return config.smallPriceId;
    case "team":    return config.teamPriceId;
    case "large":   return config.largePriceId;
  }
}

export async function POST(request: Request) {
  try {
    if (isDemoMode) {
      return NextResponse.json({ error: "This action is disabled on the demo." }, { status: 403 });
    }

    const session = await auth.api.getSession({ headers: new Headers(await headers()) });
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const membership = await getCachedMembership(session.user.id);
    if (!membership?.organizationId) {
      return NextResponse.json({ error: "No organization found" }, { status: 400 });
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
    const extraUsers = Math.max(0, parseInt(body.extraUsers ?? "0", 10) || 0);

    if (!VALID_PLANS.includes(plan as ValidPlan)) {
      return NextResponse.json(
        { error: `Invalid plan. Must be one of: ${VALID_PLANS.join(", ")}` },
        { status: 400 },
      );
    }

    const config = await getStripeConfig();
    const priceId = getPriceId(plan as ValidPlan, config);

    if (!priceId) {
      return NextResponse.json(
        { error: `Stripe price ID not configured for ${plan} plan` },
        { status: 500 },
      );
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const stripe = await getStripeClient();

    // Build the line items: base plan + optional extra user seats
    const lineItems: { price: string; quantity: number }[] = [
      { price: priceId, quantity: 1 },
    ];

    if (extraUsers > 0 && config.extraUserPriceId) {
      lineItems.push({ price: config.extraUserPriceId, quantity: extraUsers });
    }

    const checkoutSession = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer_email: session.user.email,
      line_items: lineItems,
      allow_promotion_codes: true,
      subscription_data: {
        trial_period_days: TRIAL_DAYS,
        metadata: {
          plan,
          extraUsers: String(extraUsers),
          organizationId: membership.organizationId,
        },
      },
      metadata: {
        type: "subscription",
        plan,
        extraUsers: String(extraUsers),
        organizationId: membership.organizationId,
      },
      success_url: `${appUrl}/settings/subscription?subscription=success`,
      cancel_url: `${appUrl}/settings/subscription`,
    });

    return NextResponse.json({ url: checkoutSession.url });
  } catch (error) {
    return apiError(showableStripeError(error), {
      fallback: "Checkout failed",
      context: { route: "subscription/checkout" },
    });
  }
}
