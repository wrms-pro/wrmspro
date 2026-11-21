import { getAuthContext } from "@/lib/get-auth-context";
import { db } from "@/lib/db";
import { withTenant } from "@/lib/tenant-db";
import { redirect } from "next/navigation";
import { isCloudMode, PLAN_FEATURES, planForSubscription, type Plan } from "@/lib/features";
import { SubscriptionSettings } from "@/features/subscription/Components/subscription-settings";
import { getStripeConfig } from "@/lib/stripe-config";
import { annualBillingAvailable } from "@/lib/subscription-plans";

export default async function SubscriptionPage() {
  if (!isCloudMode()) {
    redirect("/settings");
  }

  const authContext = await getAuthContext();
  if (!authContext) redirect("/auth/sign-in");

  const subscription = await withTenant(authContext.organizationId, (tx) =>
    tx.subscription.findUnique({
      where: { organizationId: authContext.organizationId },
      include: { plan: true },
    })
  );

  const plan: Plan = planForSubscription(subscription);

  // A demo is a trialing subscription not backed by Stripe (granted from the
  // admin panel). It carries full plan features but expires at currentPeriodEnd.
  const isDemo =
    subscription?.status === "trialing" && !subscription?.stripeSubscriptionId;

  const features = PLAN_FEATURES[plan];

  const [customerCount, memberCount, stripeConfig] = await Promise.all([
    withTenant(authContext.organizationId, (tx) =>
      tx.customer.count({
        where: { organizationId: authContext.organizationId },
      })
    ),
    db.organizationMember.count({
      where: { organizationId: authContext.organizationId },
    }),
    getStripeConfig(),
  ]);

  return (
    <SubscriptionSettings
      plan={plan}
      isDemo={isDemo}
      status={subscription?.status ?? null}
      cancelAtPeriodEnd={subscription?.cancelAtPeriodEnd ?? false}
      currentPeriodEnd={subscription?.currentPeriodEnd?.toISOString() ?? null}
      currentPeriodStart={subscription?.currentPeriodStart?.toISOString() ?? null}
      planPrice={Number(subscription?.plan.price ?? 0)}
      planInterval={subscription?.plan.interval ?? "year"}
      hasStripeCustomer={!!subscription?.stripeCustomerId}
      usage={{ customers: customerCount, members: memberCount }}
      features={features}
      annualAvailable={annualBillingAvailable(stripeConfig)}
    />
  );
}
