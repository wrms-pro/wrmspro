import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getCachedMembership } from "@/lib/cached-session";
import { getStripeClient, getStripeConfig } from "@/lib/stripe-config";
import { isDemoMode } from "@/lib/demo";
import { apiError } from "@/lib/api-error";
import { showableStripeError } from "@/lib/stripe-errors";

export async function POST(request: Request) {
  try {
    if (isDemoMode) {
      return NextResponse.json({ error: "This action is disabled on the demo." }, { status: 403 });
    }

    const session = await auth.api.getSession({ headers: await headers() });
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

    const body = await request.json();
    const plan = body.plan as string;

    if (plan !== "pro" && plan !== "enterprise") {
      return NextResponse.json(
        { error: "Invalid plan. Must be 'pro' or 'enterprise'" },
        { status: 400 },
      );
    }

    const config = await getStripeConfig();
    const priceId =
      plan === "pro" ? config.proPriceId : config.enterprisePriceId;

    if (!priceId) {
      return NextResponse.json(
        { error: `Stripe price ID not configured for ${plan} plan` },
        { status: 500 },
      );
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const stripe = await getStripeClient();

    const checkoutSession = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer_email: session.user.email,
      line_items: [{ price: priceId, quantity: 1 }],
      metadata: {
        type: "subscription",
        plan,
        organizationId: membership.organizationId,
      },
      subscription_data: {
        metadata: {
          plan,
          organizationId: membership.organizationId,
        },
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
