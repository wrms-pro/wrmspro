'use server'

import { withSuperAdmin } from '@/lib/with-super-admin'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { PLAN_PRICING } from '@/lib/pricing'
import {
  grantOrganizationAccessSchema,
  revokeOrganizationAccessSchema,
  type GrantDuration,
  type GrantOrganizationAccessInput,
} from '../Schema/adminSchema'

const DURATION_MONTHS: Record<Exclude<GrantDuration, 'forever'>, number> = {
  '1m': 1,
  '3m': 3,
  '6m': 6,
  '1y': 12,
}

function periodEndFor(duration: GrantDuration, from: Date): Date | null {
  if (duration === 'forever') return null
  const end = new Date(from)
  end.setMonth(end.getMonth() + DURATION_MONTHS[duration])
  return end
}

/**
 * The user `license.plan` is recorded against. AppSetting requires one; the
 * owner is who the Stripe webhook and onboarding use, and the acting admin is
 * the fallback for a workshop that has lost its members.
 */
async function licenseUserId(organizationId: string, fallback: string) {
  const members = await db.organizationMember.findMany({
    where: { organizationId },
    select: { userId: true, role: true },
  })
  return (members.find((m) => m.role === 'owner') ?? members[0])?.userId ?? fallback
}

/**
 * Give a workshop a plan without going through Stripe.
 *
 * Features are decided from the subscription row alone (see
 * planForSubscription), so this writes that row: the chosen plan, active, and
 * a period end of null for "forever" -- which planForSubscription reads as
 * never expiring. `license.plan` is written alongside, as every other path
 * that changes a plan does.
 *
 * Stripe ids on an existing row are left alone. A workshop that pays through
 * Stripe keeps its billing; the admin page warns that the next renewal may
 * put the paid plan back.
 */
export async function grantOrganizationAccess(input: GrantOrganizationAccessInput) {
  return withSuperAdmin(
    async (ctx) => {
      const { organizationId, plan, duration } = grantOrganizationAccessSchema.parse(input)

      const org = await db.organization.findUnique({
        where: { id: organizationId },
        select: { id: true, name: true },
      })
      if (!org) throw new Error('Organization not found')

      // Plans are named "Large", "Large (annual)" and so on. Prefer the
      // monthly, active one; any of them grants the same features.
      const candidates = await db.subscriptionPlan.findMany({
        where: { name: { contains: plan, mode: 'insensitive' } },
        select: { id: true, name: true, interval: true, isActive: true },
      })
      // A plan nobody has bought yet has no record, so create one the way the
      // Stripe path does for an install with no price configured: named so
      // planForSubscription recognises it, and with no Stripe price.
      const pricing = PLAN_PRICING[plan]
      const planRecord =
        candidates.sort(
          (a, b) =>
            Number(b.interval === 'month') - Number(a.interval === 'month') ||
            Number(b.isActive) - Number(a.isActive)
        )[0] ??
        (await db.subscriptionPlan.create({
          data: {
            name: pricing.name,
            price: pricing.monthly,
            interval: 'month',
            maxMembers: pricing.users,
            stripePriceId: null,
          },
          select: { id: true, name: true, interval: true, isActive: true },
        }))

      const now = new Date()
      const currentPeriodEnd = periodEndFor(duration, now)
      const userId = await licenseUserId(organizationId, ctx.userId)

      await withTenant(organizationId, async (tx) => {
        await tx.subscription.upsert({
          where: { organizationId },
          create: {
            organizationId,
            planId: planRecord.id,
            status: 'active',
            currentPeriodStart: now,
            currentPeriodEnd,
            cancelAtPeriodEnd: false,
          },
          update: {
            planId: planRecord.id,
            status: 'active',
            currentPeriodStart: now,
            currentPeriodEnd,
            cancelAtPeriodEnd: false,
          },
        })
        await tx.appSetting.upsert({
          where: { organizationId_key: { organizationId, key: 'license.plan' } },
          create: { organizationId, key: 'license.plan', value: plan, userId },
          update: { value: plan },
        })
      })

      return {
        organizationId,
        organizationName: org.name,
        plan: planRecord.name,
        currentPeriodEnd: currentPeriodEnd?.toISOString() ?? null,
      }
    },
    {
      audit: ({ result }) => ({
        action: 'admin.organization.grantAccess',
        entity: 'Organization',
        entityId: result.organizationId,
        message: `Granted ${result.plan} to ${result.organizationName} ${
          result.currentPeriodEnd
            ? `until ${result.currentPeriodEnd.slice(0, 10)}`
            : 'with no end date'
        }`,
        metadata: { plan: result.plan, currentPeriodEnd: result.currentPeriodEnd },
      }),
    }
  )
}

/**
 * Take back access granted by hand.
 *
 * Refused for a workshop billed through Stripe: cancelling here would stop
 * its features while Stripe went on charging, and the next renewal would turn
 * them back on. That cancellation belongs in Stripe.
 */
export async function revokeOrganizationAccess(input: { organizationId: string }) {
  return withSuperAdmin(
    async (ctx) => {
      const { organizationId } = revokeOrganizationAccessSchema.parse(input)

      const org = await db.organization.findUnique({
        where: { id: organizationId },
        select: { id: true, name: true },
      })
      if (!org) throw new Error('Organization not found')

      const userId = await licenseUserId(organizationId, ctx.userId)

      await withTenant(organizationId, async (tx) => {
        const sub = await tx.subscription.findUnique({
          where: { organizationId },
          select: { id: true, stripeSubscriptionId: true },
        })
        if (!sub) throw new Error('This workshop has no subscription to remove')
        if (sub.stripeSubscriptionId) {
          throw new Error(
            'This workshop pays through Stripe. Cancel the subscription in Stripe instead.'
          )
        }
        await tx.subscription.update({
          where: { id: sub.id },
          data: { status: 'canceled', cancelAtPeriodEnd: false },
        })
        await tx.appSetting.upsert({
          where: { organizationId_key: { organizationId, key: 'license.plan' } },
          create: { organizationId, key: 'license.plan', value: 'free', userId },
          update: { value: 'free' },
        })
      })

      return { organizationId, organizationName: org.name }
    },
    {
      audit: ({ result }) => ({
        action: 'admin.organization.revokeAccess',
        entity: 'Organization',
        entityId: result.organizationId,
        message: `Removed granted access from ${result.organizationName}`,
        metadata: {},
      }),
    }
  )
}
