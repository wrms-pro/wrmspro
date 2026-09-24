"use server";

import { headers } from "next/headers";
import { PLAN_PRICING } from "@/lib/pricing";
import { getLocale, getTranslations } from "next-intl/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { withTenant } from "@/lib/tenant-db";
import { logAudit } from "@/lib/audit";
import {
  installDefaultInspectionTemplates,
  installDefaultLaborPresets,
} from "../Lib/onboardingDefaults";
import { seedSampleData } from "../Lib/sampleData";
import {
  CHECKLIST_DISMISSED_KEY,
  SAMPLE_DATA_IDS_KEY,
} from "../Lib/onboardingKeys";
import type { ActionResult } from "@/lib/with-auth";
import { logger } from "@/lib/logger";
import { setActiveOrgCookie } from "@/lib/active-org-cookie";
import { SETTING_KEYS } from "@/features/settings/Schema/settingsSchema";
import { getStripeClient } from "@/lib/stripe-config";

const log = logger.child({ component: "onboarding" });

export async function finalizeOnboarding(
  sessionId: string
): Promise<ActionResult<{ organizationId: string }>> {
  try {
    const session = await auth.api.getSession({ headers: new Headers(await headers()) });
    if (!session?.user?.id) {
      return { success: false, error: "Unauthorized" };
    }

    const stripe = await getStripeClient();
    const checkoutSession = await stripe.checkout.sessions.retrieve(sessionId);

    if (checkoutSession.metadata?.type !== "onboarding_subscription") {
      return { success: false, error: "Invalid session" };
    }

    if (checkoutSession.metadata.userId !== session.user.id) {
      return { success: false, error: "Session mismatch" };
    }

    if (checkoutSession.status !== "complete") {
      log.warn("Attempt to finalize incomplete session", { sessionId });
      return { success: false, error: "Checkout session is not complete" };
    }

    const subscriptionId =
      typeof checkoutSession.subscription === "string"
        ? checkoutSession.subscription
        : checkoutSession.subscription?.id;

    if (!subscriptionId) {
      log.error("Missing subscription in checkout session", { sessionId });
      return { success: false, error: "Missing subscription ID" };
    }

    const workshopName = checkoutSession.metadata.workshopName;
    const loadSampleData = checkoutSession.metadata.loadSampleData === "true";
    const timezone = checkoutSession.metadata.timezone;
    const plan = checkoutSession.metadata.plan;

    // Guard against duplicate org creation
    const existingMembership = await db.organizationMember.findFirst({
      where: { userId: session.user.id },
    });
    if (existingMembership) {
      return { success: false, error: "You already belong to an organization" };
    }

    const org = await db.$transaction(async (tx) => {
      const created = await tx.organization.create({
        data: { name: workshopName },
      });
      await tx.organizationMember.create({
        data: {
          userId: session.user.id,
          organizationId: created.id,
          role: "owner",
        },
      });
      if (timezone) {
        await tx.appSetting.create({
          data: {
            organizationId: created.id,
            userId: session.user.id,
            key: SETTING_KEYS.TIMEZONE,
            value: timezone,
          },
        });
      }
      return created;
    });

    await setActiveOrgCookie(org.id);

    // Link the stripe subscription now!
    // Update Stripe subscription metadata to hold the new organizationId
    await stripe.subscriptions.update(subscriptionId, {
      metadata: { organizationId: org.id },
    });
      // The webhook will eventually catch up and write it, but we can also write it now to be fast.
      // We will let the webhook handle the actual upserting by relying on customer.subscription.updated
      // or we can just leave it since the webhook handles checkout.session.completed too, but wait:
      // The webhook for checkout.session.completed currently expects `metadata.organizationId`.
      // Since it wasn't there during checkout, the webhook might have dropped it!
      // So we should manually trigger the webhook's equivalent here or just update the Stripe metadata 
      // and let the customer.subscription.updated webhook handle it!
      
      // Let's also do a quick initial insert so the user isn't blocked.
      const stripeSubscription = await stripe.subscriptions.retrieve(subscriptionId);
      const currentItem = stripeSubscription.items.data[0];
      const stripeCustomerId = typeof stripeSubscription.customer === 'string' ? stripeSubscription.customer : stripeSubscription.customer?.id ?? null;

      // Find plan mapping
      const planMetaMap: Record<string, { price: number; maxMembers: number }> = {
        starter: { price: PLAN_PRICING.starter.monthly, maxMembers: PLAN_PRICING.starter.users },
        small: { price: PLAN_PRICING.small.monthly, maxMembers: PLAN_PRICING.small.users },
        team: { price: PLAN_PRICING.team.monthly, maxMembers: PLAN_PRICING.team.users },
        large: { price: PLAN_PRICING.large.monthly, maxMembers: PLAN_PRICING.large.users },
      };
      const planMeta = planMetaMap[plan] ?? { price: 0, maxMembers: 1 };
      
      // Upsert plan if needed
      const subscriptionPlan = await db.subscriptionPlan.upsert({
        where: { stripePriceId: currentItem?.price?.id ?? 'unknown' },
        create: {
          name: plan,
          stripePriceId: currentItem?.price?.id ?? null,
          price: planMeta.price,
          interval: 'month',
          maxMembers: planMeta.maxMembers,
        },
        update: {}
      });

      await withTenant(org.id, (tx) =>
        tx.subscription.upsert({
          where: { organizationId: org.id },
          create: {
            organizationId: org.id,
            planId: subscriptionPlan.id,
            stripeSubscriptionId: subscriptionId,
            stripeCustomerId,
            status: stripeSubscription.status === 'trialing' ? 'trialing' : 'active',
            extraUsers: 0,
            currentPeriodStart: currentItem?.current_period_start
              ? new Date(currentItem.current_period_start * 1000)
              : null,
            currentPeriodEnd: currentItem?.current_period_end
              ? new Date(currentItem.current_period_end * 1000)
              : null,
          },
          update: {
            stripeSubscriptionId: subscriptionId,
            status: stripeSubscription.status === 'trialing' ? 'trialing' : 'active',
          },
        })
      );
      
      await withTenant(org.id, (tx) =>
        tx.appSetting.upsert({
          where: { organizationId_key: { organizationId: org.id, key: 'license.plan' } },
          create: {
            organizationId: org.id,
            key: 'license.plan',
            value: plan,
            userId: session.user.id,
          },
          update: { value: plan },
        })
      );

    try {
      const [locale, t] = await Promise.all([
        getLocale(),
        getTranslations("onboarding"),
      ]);

      const template = await installDefaultInspectionTemplates(org.id, locale);
      await installDefaultLaborPresets(org.id, session.user.id, t);

      if (loadSampleData) {
        const sampleIds = await seedSampleData(
          org.id,
          session.user.id,
          t,
          template
        );
        await withTenant(org.id, (tx) =>
          tx.appSetting.create({
            data: {
              organizationId: org.id,
              key: SAMPLE_DATA_IDS_KEY,
              value: JSON.stringify(sampleIds),
              userId: session.user.id,
            },
          })
        );
      }

      await withTenant(org.id, (tx) =>
        tx.appSetting.create({
          data: {
            organizationId: org.id,
            key: CHECKLIST_DISMISSED_KEY,
            value: "false",
            userId: session.user.id,
          },
        })
      );
    } catch (setupError) {
      log.error("First-run setup failed", { err: setupError });
    }

    const h = await headers();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
    const userAgent = h.get("user-agent") || null;
    const ctx = { userId: session.user.id, organizationId: org.id };
    logAudit(ctx, {
      action: "auth.register",
      message: `New user registered: ${session.user.email}`,
      ip, userAgent,
    }).catch((err) => {
      // Audit is best effort here -- onboarding must not fail over it -- but a
      // missing audit row should at least be visible.
      log.warn("audit log write failed", { err });
    });
    logAudit(ctx, {
      action: "organization.create",
      entity: "Organization",
      entityId: org.id,
      message: `Created organization: ${workshopName}`,
      metadata: { organizationName: workshopName },
      ip, userAgent,
    }).catch((err) => {
      // Audit is best effort here -- onboarding must not fail over it -- but a
      // missing audit row should at least be visible.
      log.warn("audit log write failed", { err });
    });

    return { success: true, data: { organizationId: org.id } };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "An unexpected error occurred";
    log.error("Onboarding finalize failed", { reason: message });
    return { success: false, error: message };
  }
}
