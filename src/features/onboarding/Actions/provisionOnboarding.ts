'use server'

import { headers } from 'next/headers'
import { PLAN_PRICING } from '@/lib/pricing'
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

const log = logger.child({ component: 'onboarding-provision' })

export async function provisionOnboarding(
  workshopName: string,
  loadSampleData: boolean,
  plan: string,
  timezone?: string
): Promise<ActionResult<{ organizationId: string }>> {
  try {
    const session = await auth.api.getSession({ headers: new Headers(await headers()) })
    if (!session?.user?.id) {
      return { success: false, error: 'Unauthorized' }
    }

    // Guard against duplicate org creation
    const existingMembership = await db.organizationMember.findFirst({
      where: { userId: session.user.id },
    })
    if (existingMembership) {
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

    // Find plan mapping
    const planMetaMap: Record<string, { price: number; maxMembers: number }> = {
      starter: { price: PLAN_PRICING.starter.monthly, maxMembers: PLAN_PRICING.starter.users },
      small: { price: PLAN_PRICING.small.monthly, maxMembers: PLAN_PRICING.small.users },
      team: { price: PLAN_PRICING.team.monthly, maxMembers: PLAN_PRICING.team.users },
      large: { price: PLAN_PRICING.large.monthly, maxMembers: PLAN_PRICING.large.users },
    }
    // Enforce clean state onboarding: do not seed demo data or override plan for new real workshops
    const enforceCleanState = true
    const shouldLoadSampleData = enforceCleanState ? false : loadSampleData

    // When the user selects "Demo" (loadSampleData = true), unlock ALL features
    // by granting the top-tier 'large' plan trial, removing all paywalls and restrictions.
    const effectivePlan = shouldLoadSampleData ? 'large' : plan
    const planMeta = planMetaMap[effectivePlan] ?? { price: 0, maxMembers: 15 }

    // Set a dummy price ID for the plan
    const dummyPriceId = `price_dummy_${effectivePlan}`

    // Upsert plan if needed
    const subscriptionPlan = await db.subscriptionPlan.upsert({
      where: { stripePriceId: dummyPriceId },
      create: {
        name: effectivePlan,
        stripePriceId: dummyPriceId,
        price: planMeta.price,
        interval: 'month',
        maxMembers: planMeta.maxMembers,
      },
      update: {},
    })

    const now = new Date()
    // 14 day trial
    const trialEnd = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000)

    await withTenant(org.id, (tx) =>
      tx.subscription.upsert({
        where: { organizationId: org.id },
        create: {
          organizationId: org.id,
          planId: subscriptionPlan.id,
          stripeSubscriptionId: null,
          stripeCustomerId: null,
          status: 'trialing',
          extraUsers: 0,
          currentPeriodStart: now,
          currentPeriodEnd: trialEnd,
        },
        update: {
          status: 'trialing',
          currentPeriodStart: now,
          currentPeriodEnd: trialEnd,
        },
      })
    )

    await withTenant(org.id, (tx) =>
      tx.appSetting.upsert({
        where: { organizationId_key: { organizationId: org.id, key: 'license.plan' } },
        create: {
          organizationId: org.id,
          key: 'license.plan',
          value: effectivePlan,
          userId: session.user.id,
        },
        update: { value: effectivePlan },
      })
    )

    try {
      const [locale, t] = await Promise.all([getLocale(), getTranslations('onboarding')])

      const template = await installDefaultInspectionTemplates(org.id, locale)
      await installDefaultLaborPresets(org.id, session.user.id, t)

      if (shouldLoadSampleData) {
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
    log.error('Onboarding provisioning failed', { reason: message })
    return { success: false, error: message }
  }
}
