import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { getStripeClient } from "@/lib/stripe-config";
import { isDemoMode } from "@/lib/demo";
import { apiError } from "@/lib/api-error";
import { showableStripeError } from "@/lib/stripe-errors";

export async function POST() {
  try {
    if (isDemoMode) {
      return NextResponse.json({ error: "This action is disabled on the demo." }, { status: 403 });
    }

    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const membership = await db.organizationMember.findFirst({
      where: { userId: session.user.id },
      select: { organizationId: true },
    });

    if (!membership?.organizationId) {
      return NextResponse.json(
        { error: "No organization found" },
        { status: 400 },
      );
    }

    const subscription = await db.subscription.findUnique({
      where: { organizationId: membership.organizationId },
      select: { stripeCustomerId: true },
    });

    if (!subscription?.stripeCustomerId) {
      return NextResponse.json(
        { error: "No billing account found" },
        { status: 400 },
      );
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const stripe = await getStripeClient();

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: subscription.stripeCustomerId,
      return_url: `${appUrl}/settings/subscription`,
    });

    return NextResponse.json({ url: portalSession.url });
  } catch (error) {
    return apiError(showableStripeError(error), {
      fallback: "Failed to create billing portal session",
      context: { route: "subscription/billing-portal" },
    });
  }
}
