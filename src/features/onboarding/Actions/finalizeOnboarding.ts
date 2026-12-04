'use server'

import { headers } from 'next/headers'
import { isPricedPlan } from '@/lib/pricing'
import { planRecordFor, summariseStripeSubscription } from '@/lib/subscription-plans'
import { getLocale, getTranslations } from 'next-intl/server'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { logAudit } from '@/lib/audit'
import {
  installDefaultInspectionTemplates,
  installDefaultLaborPresets,
} from '../Lib/onboardingDefaults'
import { seedSampleData } from '../Lib/sampleData'
import { CHECKLIST_DISMISSED_KEY, SAMPLE_DATA_IDS_KEY } from '../Lib/onboardingKeys'
import type { ActionResult } from '@/lib/with-auth'
import { logger } from '@/lib/logger'
import { setActiveOrgCookie } from '@/lib/active-org-cookie'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { getStripeClient, getStripeConfig } from '@/lib/stripe-config'

const log = logger.child({ component: 'onboarding' })

export async function finalizeOnboarding(
  sessionId: string
): Promise<ActionResult<{ organizationId: string }>> {
  try {
    const session = await auth.api.getSession({ headers: new Headers(await headers()) })
    if (!session?.user?.id) {
      return { success: false, error: 'Unauthorized' }
    }

    const stripe = await getStripeClient()
    const checkoutSession = await stripe.checkout.sessions.retrieve(sessionId)

    if (checkoutSession.metadata?.type !== 'onboarding_subscription') {
      return { success: false, error: 'Invalid session' }
    }

    if (checkoutSession.metadata.userId !== session.user.id) {
      return { success: false, error: 'Session mismatch' }
    }

    if (checkoutSession.status !== 'complete') {
      log.warn('Attempt to finalize incomplete session', { sessionId })
      return { success: false, error: 'Checkout session is not complete' }
    }

    const subscriptionId =
      typeof checkoutSession.subscription === 'string'
        ? checkoutSession.subscription
        : checkoutSession.subscription?.id

    if (!subscriptionId) {
      log.error('Missing subscription in checkout session', { sessionId })
      return { success: false, error: 'Missing subscription ID' }
    }

    const workshopName = checkoutSession.metadata.workshopName
    // Enforce clean state onboarding: never seed demo sample data for new workshops
    const enforceCleanState = true
    const loadSampleData = enforceCleanState
      ? false
      : checkoutSession.metadata.loadSampleData === 'true'
    const timezone = checkoutSession.metadata.timezone
    const plan = checkoutSession.metadata.plan

    // Guard against duplicate org creation -- but a user who already has a
    // workshop is not always an error. A refresh of the finalize page, or a
    // retry after a finalize that stopped between creating the workshop and
    // recording its subscription, arrives here too, with Stripe already
    // charging. Both used to be told "You already belong to an organization"
    // and left on the free plan they had paid to leave.
    const existingMembership = await db.organizationMember.findFirst({
      where: { userId: session.user.id },
    })
    if (existingMembership) {
      const orgId = existingMembership.organizationId
      const linked = await withTenant(orgId, (tx) =>
        tx.subscription.findUnique({
          where: { organizationId: orgId },
          select: { stripeSubscriptionId: true },
        })
      )
      if (linked?.stripeSubscriptionId === subscriptionId) {
        await setActiveOrgCookie(orgId)
        return { success: true, data: { organizationId: orgId } }
      }
      if (!linked?.stripeSubscriptionId) {
        await linkOnboardingSubscription(orgId, subscriptionId, plan, session.user.id)
        await setActiveOrgCookie(orgId)
        return { success: true, data: { organizationId: orgId } }
      }
      return { success: false, error: 'You already belong to an organization' }
    }

    const org = await db.$transaction(async (tx) => {
      const created = await tx.organization.create({
        data: { name: workshopName },
      })
      await tx.organizationMember.create({
        data: {
          userId: session.user.id,
          organizationId: created.id,
          role: 'owner',
        },
      })
      if (timezone) {
        await tx.appSetting.create({
          data: {
            organizationId: created.id,
            userId: session.user.id,
            key: SETTING_KEYS.TIMEZONE,
            value: timezone,
          },
        })
      }
      return created
    })

    await setActiveOrgCookie(org.id)

    await linkOnboardingSubscription(org.id, subscriptionId, plan, session.user.id)

    try {
      const [locale, t] = await Promise.all([getLocale(), getTranslations('onboarding')])

      const template = await installDefaultInspectionTemplates(org.id, locale)
      await installDefaultLaborPresets(org.id, session.user.id, t)

      if (loadSampleData) {
        const sampleIds = await seedSampleData(org.id, session.user.id, t, template)
        await withTenant(org.id, (tx) =>
          tx.appSetting.create({
            data: {
              organizationId: org.id,
              key: SAMPLE_DATA_IDS_KEY,
              value: JSON.stringify(sampleIds),
              userId: session.user.id,
            },
          })
        )
      }

      await withTenant(org.id, (tx) =>
        tx.appSetting.create({
          data: {
            organizationId: org.id,
            key: CHECKLIST_DISMISSED_KEY,
            value: 'false',
            userId: session.user.id,
          },
        })
      )
    } catch (setupError) {
      log.error('First-run setup failed', { err: setupError })
    }

    const h = await headers()
    const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || null
    const userAgent = h.get('user-agent') || null
    const ctx = { userId: session.user.id, organizationId: org.id }
    logAudit(ctx, {
      action: 'auth.register',
      message: `New user registered: ${session.user.email}`,
      ip,
      userAgent,
    }).catch((err) => {
      // Audit is best effort here -- onboarding must not fail over it -- but a
      // missing audit row should at least be visible.
      log.warn('audit log write failed', { err })
    })
    logAudit(ctx, {
      action: 'organization.create',
      entity: 'Organization',
      entityId: org.id,
      message: `Created organization: ${workshopName}`,
      metadata: { organizationName: workshopName },
      ip,
      userAgent,
    }).catch((err) => {
      // Audit is best effort here -- onboarding must not fail over it -- but a
      // missing audit row should at least be visible.
      log.warn('audit log write failed', { err })
    })

    return { success: true, data: { organizationId: org.id } }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'An unexpected error occurred'
    log.error('Onboarding finalize failed', { reason: message })
    return { success: false, error: message }
  }
}

/**
 * Record a paid onboarding subscription against its workshop.
 *
 * Checkout ran before the workshop existed, so the subscription's metadata
 * names no organisation until this adds it -- which is also what lets the
 * webhook's later events find the workshop. The subscription row is written
 * here as well, rather than waiting for a webhook, so the owner lands on the
 * plan they paid for.
 */
async function linkOnboardingSubscription(
  organizationId: string,
  subscriptionId: string,
  plan: string | undefined,
  userId: string
) {
  const stripe = await getStripeClient()
  const config = await getStripeConfig()

  await stripe.subscriptions.update(subscriptionId, {
    metadata: { organizationId },
  })

  const stripeSubscription = await stripe.subscriptions.retrieve(subscriptionId)
  const summary = summariseStripeSubscription(stripeSubscription, config)
  // The price Stripe is charging decides the plan; the checkout's own note of
  // it is the fallback for a price this install does not know.
  const planKey = summary.plan ?? (plan && isPricedPlan(plan) ? plan : null)
  if (!planKey) {
    throw new Error('The subscription is not for a known plan')
  }
  const subscriptionPlan = await planRecordFor(planKey, config, summary.interval)
  const stripeCustomerId =
    typeof stripeSubscription.customer === 'string'
      ? stripeSubscription.customer
      : (stripeSubscription.customer?.id ?? null)
  // Stripe's own status, as the subscription.updated webhook records it. This
  // used to write "active" for anything that was not trialing, so a checkout
  // whose first payment was still incomplete unlocked the paid plan anyway.
  const status = stripeSubscription.status

  await withTenant(organizationId, async (tx) => {
    const row = {
      planId: subscriptionPlan.id,
      stripeSubscriptionId: subscriptionId,
      stripeCustomerId,
      status,
      extraUsers: summary.extraUsers ?? 0,
      currentPeriodStart: summary.currentPeriodStart,
      currentPeriodEnd: summary.currentPeriodEnd,
    }
    await tx.subscription.upsert({
      where: { organizationId },
      create: { organizationId, ...row },
      update: row,
    })
    await tx.appSetting.upsert({
      where: { organizationId_key: { organizationId, key: 'license.plan' } },
      create: { organizationId, key: 'license.plan', value: planKey, userId },
      update: { value: planKey },
    })
  })
}
