import { cache } from 'react'
import { db } from './db'
import { withTenant } from './tenant-db'

export type Plan = 'free' | 'pro' | 'enterprise' | 'white-label'

export type PlanFeatures = {
  maxOrganizations: number
  maxCustomers: number
  maxUsers: number
  templates: number
  customTemplates: boolean
  reports: boolean
  smtp: boolean
  api: boolean
  payments: boolean
  customFields: boolean
  sms: boolean
  telegram: boolean
  whatsapp: boolean
  brandingRemoved: boolean
  customPlatformName: boolean
  maxImagesPerService: number
  maxDiagnosticsPerService: number
  maxDocumentsPerService: number
  customerPortal: boolean
  ai: boolean
  tireHotel: boolean
}

export const PLAN_FEATURES: Record<Plan, PlanFeatures> = {
  free: {
    maxOrganizations: 1,
    maxCustomers: 5,
    maxUsers: 1,
    templates: 2,
    customTemplates: false,
    reports: true,
    smtp: false,
    api: false,
    payments: false,
    customFields: false,
    sms: false,
    telegram: false,
    whatsapp: false,
    brandingRemoved: false,
    customPlatformName: false,
    maxImagesPerService: 5,
    maxDiagnosticsPerService: 5,
    maxDocumentsPerService: 5,
    customerPortal: false,
    ai: true,
    tireHotel: false,
  },
  pro: {
    maxOrganizations: 3,
    maxCustomers: 999999,
    maxUsers: 5,
    templates: 999999,
    customTemplates: true,
    reports: true,
    smtp: true,
    api: true,
    payments: true,
    customFields: true,
    sms: true,
    telegram: true,
    whatsapp: true,
    brandingRemoved: true,
    customPlatformName: true,
    maxImagesPerService: 30,
    maxDiagnosticsPerService: 30,
    maxDocumentsPerService: 30,
    customerPortal: true,
    ai: true,
    tireHotel: true,
  },
  enterprise: {
    maxOrganizations: 10,
    maxCustomers: 999999,
    maxUsers: 50,
    templates: 999999,
    customTemplates: true,
    reports: true,
    smtp: true,
    api: true,
    payments: true,
    customFields: true,
    sms: true,
    telegram: true,
    whatsapp: true,
    brandingRemoved: true,
    customPlatformName: true,
    maxImagesPerService: 100,
    maxDiagnosticsPerService: 100,
    maxDocumentsPerService: 100,
    customerPortal: true,
    ai: true,
    tireHotel: true,
  },
  'white-label': {
    maxOrganizations: 999999,
    maxCustomers: 999999,
    maxUsers: 999999,
    templates: 999999,
    customTemplates: true,
    reports: true,
    smtp: true,
    api: true,
    payments: true,
    customFields: true,
    sms: true,
    telegram: true,
    whatsapp: true,
    brandingRemoved: true,
    customPlatformName: true,
    maxImagesPerService: 999999,
    maxDiagnosticsPerService: 999999,
    maxDocumentsPerService: 999999,
    customerPortal: true,
    ai: true,
    tireHotel: true,
  },
}

export function isCloudMode(): boolean {
  return process.env.WRMS_MODE === 'cloud'
}

// Grace period (in ms) after currentPeriodEnd before we cut off features.
// Gives Stripe time to process renewals and deliver webhooks, and the daily
// cron time to sync. 3 days covers Stripe's initial retry window.
const SUBSCRIPTION_GRACE_MS = 3 * 24 * 60 * 60 * 1000

/** The subscription fields the plan decision actually depends on. */
export type SubscriptionForPlan = {
  status: string
  currentPeriodEnd: Date | null
  plan: { name: string }
}

/**
 * Which plan a subscription grants, as a pure function.
 *
 * Extracted from getFeatures so getMaxOrganizations can decide across several
 * organisations from one query instead of one query each -- and so the rules
 * (status, grace period, plan-name matching) can be tested without a database.
 */
export function planForSubscription(
  subscription: SubscriptionForPlan | null,
  now: Date = new Date()
): Plan {
  if (!subscription) return 'free'

  // Only active and trialing subscriptions grant premium features
  if (subscription.status !== 'active' && subscription.status !== 'trialing') return 'free'

  // Defense-in-depth: if the billing period has ended and grace has elapsed,
  // treat as expired even if status hasn't been updated yet (missed webhook).
  if (subscription.currentPeriodEnd) {
    const graceDeadline = new Date(subscription.currentPeriodEnd.getTime() + SUBSCRIPTION_GRACE_MS)
    if (now > graceDeadline) return 'free'
  }

  const name = subscription.plan.name.toLowerCase()
  if (name.includes('enterprise')) return 'enterprise'
  if (name.includes('pro')) return 'pro'
  return 'free'
}

export const getFeatures = cache(async (organizationId: string): Promise<PlanFeatures> => {
  if (isCloudMode()) {
    const subscription = await withTenant(organizationId, (tx) =>
      tx.subscription.findUnique({
        where: { organizationId },
        include: { plan: true },
      })
    )
    return PLAN_FEATURES[planForSubscription(subscription)]
  }

  // Self-hosted mode — all features unlocked, license only controls branding
  const settings = await withTenant(organizationId, (tx) =>
    tx.appSetting.findMany({
      where: {
        organizationId,
        key: { in: ['license.valid', 'license.expiresAt'] },
      },
    })
  )

  const map = new Map(settings.map((s) => [s.key, s.value]))
  const isValid = map.get('license.valid') === 'true'
  const expiresAt = map.get('license.expiresAt')
  const hasLicense = isValid && (!expiresAt || new Date(expiresAt) > new Date())

  return {
    ...PLAN_FEATURES['white-label'],
    brandingRemoved: hasLicense,
    customPlatformName: hasLicense,
  }
})

/**
 * Returns the max organizations a user is allowed based on their best plan
 * across all orgs they own. In self-hosted mode, returns unlimited.
 */
export async function getMaxOrganizations(userId: string): Promise<number> {
  if (!isCloudMode()) return 999999

  const ownedOrgs = await db.organizationMember.findMany({
    where: { userId, role: 'owner' },
    select: { organizationId: true },
  })
  if (ownedOrgs.length === 0) return PLAN_FEATURES.free.maxOrganizations

  // One query for every owned organisation. This used to await getFeatures
  // inside the loop -- a database round trip per organisation, run in series,
  // on a path that gates creating one. Fine at one organisation and linear
  // after that.
  //
  // Deliberately NOT in a tenant transaction, and it cannot be: it asks about
  // several organisations at once, and `app.current_organization` holds one.
  // Under row-level security this returns nothing -- no error, just an empty
  // result -- and every owner would be told they may create one workshop on
  // the free plan regardless of what they pay. `check:tenancy` counts it as
  // `several-organizations` so it stays visible, and ADR-014 class 4 records
  // what has to happen before RLS is switched on.
  const subscriptions = await db.subscription.findMany({
    where: { organizationId: { in: ownedOrgs.map((m) => m.organizationId) } },
    include: { plan: true },
  })

  return subscriptions.reduce(
    (best, subscription) =>
      Math.max(best, PLAN_FEATURES[planForSubscription(subscription)].maxOrganizations),
    PLAN_FEATURES.free.maxOrganizations
  )
}

export class FeatureGatedError extends Error {
  feature: string

  constructor(feature: string, message?: string) {
    super(message ?? `This feature requires an upgraded plan: ${feature}`)
    this.name = 'FeatureGatedError'
    this.feature = feature
  }
}

export async function requireFeature(
  organizationId: string,
  feature: keyof PlanFeatures
): Promise<void> {
  const features = await getFeatures(organizationId)
  if (!features[feature]) {
    throw new FeatureGatedError(feature)
  }
}
