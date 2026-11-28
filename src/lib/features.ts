import { cache } from 'react'
import { db } from './db'
import { withTenant } from './tenant-db'
import { AuthorizationError } from './errors'

/**
 * How long a new workshop gets before it has to pay. One definition, used by
 * the Stripe checkout trial and by the trial a new organisation is given, so
 * the two cannot drift apart.
 */
export const TRIAL_DAYS = 14

export type Plan = 'free' | 'starter' | 'small' | 'team' | 'large' | 'white-label'

/**
 * 'free' is not a tier anyone can stay on. It is the state an organisation is
 * in before it has paid and after its trial has lapsed: the application still
 * loads, so the owner can reach billing and subscribe, and everything that
 * would let them keep operating for nothing is off.
 *
 * The key is still called 'free' because it is written to the license.plan
 * setting and read back by the subscription cron and the webhook; renaming it
 * would mean migrating rows that already exist to gain nothing.
 */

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
  ai: boolean
  tireHotel: boolean
  customerPortal: boolean
}

export const PLAN_FEATURES: Record<Plan, PlanFeatures> = {
  free: {
    maxOrganizations: 1,
    maxCustomers: 0,
    maxUsers: 1,
    templates: 0,
    customTemplates: false,
    reports: false,
    smtp: false,
    api: false,
    payments: false,
    customFields: false,
    sms: false,
    telegram: false,
    whatsapp: false,
    brandingRemoved: false,
    customPlatformName: false,
    maxImagesPerService: 0,
    maxDiagnosticsPerService: 0,
    maxDocumentsPerService: 0,
    ai: false,
    tireHotel: false,
    customerPortal: false,
  },
  starter: {
    maxOrganizations: 1,
    maxCustomers: 999999,
    maxUsers: 1,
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
    ai: true,
    tireHotel: true,
    customerPortal: true,
  },
  small: {
    maxOrganizations: 3,
    maxCustomers: 999999,
    maxUsers: 3,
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
    ai: true,
    tireHotel: true,
    customerPortal: true,
  },
  team: {
    maxOrganizations: 5,
    maxCustomers: 999999,
    maxUsers: 6,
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
    ai: true,
    tireHotel: true,
    customerPortal: true,
  },
  large: {
    maxOrganizations: 10,
    maxCustomers: 999999,
    maxUsers: 15,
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
    ai: true,
    tireHotel: true,
    customerPortal: true,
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
    ai: true,
    tireHotel: true,
    customerPortal: true,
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
  extraUsers: number
  /** Absent on a local trial, which is what separates the two grace rules below. */
  stripeSubscriptionId?: string | null
}

/**
 * Which plan a subscription grants, as a pure function.
 *
 * Extracted from getFeatures so getMaxOrganizations can judge several
 * organisations' subscriptions with one copy of the rules, and so those rules
 * (status, grace period, plan-name matching) can be tested without a database.
 *
 * It was extracted to collapse a per-organisation loop into one query. Row-level
 * security has since taken the collapsed query back -- see getMaxOrganizations --
 * but the extraction is worth keeping on its own merits: the rules are what
 * decide whether someone gets what they paid for, and they should not be
 * reachable only through a database call.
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
    // Grace exists so a renewal Stripe is still retrying does not lock a
    // paying customer out. A trial has no renewal in flight, so extending it
    // by three days would just turn a seven-day trial into a ten-day one.
    const grace = subscription.status === 'trialing' ? 0 : SUBSCRIPTION_GRACE_MS
    const graceDeadline = new Date(subscription.currentPeriodEnd.getTime() + grace)
    if (now >= graceDeadline) return 'free'
  } else if (subscription.status === 'trialing') {
    // A trial without a defined expiration date cannot be verified as active; fail closed.
    return 'free'
  }

  const name = subscription.plan.name.toLowerCase()
  if (name.includes('large')) return 'large'
  if (name.includes('team')) return 'team'
  if (name.includes('small')) return 'small'
  if (name.includes('starter')) return 'starter'
  return 'free'
}

/**
 * The organisation's subscription row, read once per request.
 *
 * Both getFeatures and the authenticated layout's paywall check need it, and
 * they used to each open their own transaction for the same row on every
 * navigation. React's cache() hands the second caller the first caller's
 * promise, so concurrent callers share one round trip as well.
 */
export const getSubscriptionForOrg = cache(async (organizationId: string) =>
  withTenant(organizationId, (tx) =>
    tx.subscription.findUnique({
      where: { organizationId },
      include: { plan: true },
    })
  )
)

export const getFeatures = cache(async (organizationId: string): Promise<PlanFeatures> => {
  if (isCloudMode()) {
    const subscription = await getSubscriptionForOrg(organizationId)
    const basePlan = PLAN_FEATURES[planForSubscription(subscription)]
    const extraUsers = subscription?.extraUsers ?? 0
    return {
      ...basePlan,
      // Extra purchased user seats stack on top of the base plan's limit
      maxUsers: basePlan.maxUsers + extraUsers,
    }
  }

  const settings = await withTenant(organizationId, (tx) =>
    tx.appSetting.findMany({
      where: { organizationId, key: { in: ['license.valid', 'license.expiresAt'] } },
    })
  )

  const valid = settings.find((s) => s.key === 'license.valid')?.value === 'true'
  const expiresAt = settings.find((s) => s.key === 'license.expiresAt')?.value

  const isExpired = expiresAt ? new Date(expiresAt) < new Date() : false
  const hasValidLicense = valid && !isExpired

  return {
    ...PLAN_FEATURES['white-label'],
    brandingRemoved: hasValidLicense,
    customPlatformName: hasValidLicense,
  }
})

/**
 * Returns the max organizations a user is allowed based on their best plan
 * across all orgs they own. In self-hosted mode, returns unlimited.
 */
export async function getMaxOrganizations(userId: string): Promise<number> {
  if (!isCloudMode()) return 999999

  // `organization_members` carries no policy -- it is how a session discovers
  // which organisations it may act for, so a policy keyed on the current one
  // would be circular. That is what makes the loop below possible at all.
  const ownedOrgs = await db.organizationMember.findMany({
    where: { userId, role: 'owner' },
    select: { organizationId: true },
  })
  if (ownedOrgs.length === 0) return PLAN_FEATURES.free.maxOrganizations

  // ADR-014 class 4, resolved: one `withTenant` per owned organisation.
  //
  // This was a single `findMany` with `organizationId: { in: [...] }`, and
  // that was a deliberate fix -- it replaced a loop that ran a round trip per
  // organisation on the path that gates creating one. Row-level security takes
  // the collapsed form away: `app.current_organization` holds one organisation
  // and a policy comparing against it matches at most one of the ids in that
  // list, so the query would have returned nothing. Not an error, an empty
  // result -- and an empty result reads as the free plan, so every owner,
  // however much they pay, would be told they may not create another workshop,
  // with nothing in the logs.
  //
  // So the loop comes back. The cost is bounded by something better than good
  // intentions: N is the number of workshops this user owns, and owning one
  // required passing this very check, so N cannot exceed the maximum the best
  // plan allows. In practice it is one or two.
  //
  // Sequential rather than Promise.all: each iteration opens its own
  // transaction, and therefore takes its own connection out of a pool of ten.
  let best = PLAN_FEATURES.free.maxOrganizations
  for (const { organizationId } of ownedOrgs) {
    const subscription = await withTenant(organizationId, (tx) =>
      tx.subscription.findUnique({
        where: { organizationId },
        include: { plan: true },
      })
    )
    best = Math.max(best, PLAN_FEATURES[planForSubscription(subscription)].maxOrganizations)
  }
  return best
}

export class FeatureGatedError extends Error {
  feature: string

  constructor(feature: string, message?: string) {
    super(message ?? `This feature requires an upgraded plan: ${feature}`)
    this.name = 'FeatureGatedError'
    this.feature = feature
  }
}

export class SubscriptionExpiredError extends AuthorizationError {
  constructor(actionDescription: string = 'perform this action') {
    super(
      `Your 14-day free trial has expired. An active subscription is required to ${actionDescription}. Please visit Settings -> Subscription to subscribe.`
    )
    this.name = 'SubscriptionExpiredError'
  }
}

/**
 * Automatically downgrades an expired subscription to the free tier:
 * 1. Ensures the 'plan_free' tier exists in subscription_plans.
 * 2. Sets the subscription status to 'canceled' and planId to 'plan_free'.
 * 3. Sets license.plan to 'free' in appSetting.
 */
export async function downgradeExpiredSubscription(
  subscriptionId: string,
  organizationId: string
): Promise<void> {
  let freePlan = await db.subscriptionPlan.findFirst({
    where: { OR: [{ id: 'plan_free' }, { name: 'Free' }] },
    select: { id: true },
  })

  if (!freePlan) {
    freePlan = await db.subscriptionPlan.create({
      data: {
        id: 'plan_free',
        name: 'Free',
        price: 0,
        maxMembers: 1,
        interval: 'month',
      },
      select: { id: true },
    })
  }

  const orgMember = await db.organizationMember.findFirst({
    where: { organizationId },
    select: { userId: true },
  })

  await withTenant(organizationId, async (tx) => {
    await tx.subscription.update({
      where: { id: subscriptionId },
      data: {
        status: 'canceled',
        planId: freePlan.id,
      },
    })

    if (orgMember) {
      await tx.appSetting.upsert({
        where: { organizationId_key: { organizationId, key: 'license.plan' } },
        create: {
          organizationId,
          key: 'license.plan',
          value: 'free',
          userId: orgMember.userId,
        },
        update: { value: 'free' },
      })
    }
  })
}

/**
 * Returns whether an organisation currently has an active paid subscription
 * or an unexpired 14-day trial. Pure check on subscription status and period dates.
 * If a local or Stripe trial has lapsed past its end date, automatically downgrades
 * the database record to status 'canceled', planId 'plan_free', and license.plan 'free'.
 */
export async function isSubscriptionActive(
  organizationId: string,
  now: Date = new Date()
): Promise<boolean> {
  if (!isCloudMode()) return true
  const subscription = await getSubscriptionForOrg(organizationId)
  const plan = planForSubscription(subscription, now)

  // Defense-in-depth: if subscription is trialing and period has expired,
  // or if plan evaluates to 'free' on a trialing subscription, automatically
  // downgrade the subscription row and organization settings immediately.
  const isTrialExpired =
    subscription &&
    subscription.status === 'trialing' &&
    ((subscription.currentPeriodEnd != null && now > subscription.currentPeriodEnd) ||
      plan === 'free')

  if (isTrialExpired) {
    try {
      await downgradeExpiredSubscription(subscription.id, organizationId)
    } catch {
      // Entitlement is blocked by returning false; safe ignore on db failure
    }
    return false
  }

  return plan !== 'free'
}

/**
 * Defense-in-depth backend entitlement guard for operational mutations
 * (creating vehicles, work orders, quotes, inventory, appointments).
 * Blocks execution if the 14-day trial has expired and there is no active paid plan.
 */
export async function requireActiveSubscription(
  organizationId: string,
  actionDescription: string = 'perform this action'
): Promise<void> {
  if (!isCloudMode()) return
  const active = await isSubscriptionActive(organizationId)
  if (!active) {
    throw new SubscriptionExpiredError(actionDescription)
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
