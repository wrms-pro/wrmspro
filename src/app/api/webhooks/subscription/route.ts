import { NextResponse } from 'next/server'
import { isPricedPlan } from '@/lib/pricing'
import { planRecordFor, summariseStripeSubscription } from '@/lib/subscription-plans'
import Stripe from 'stripe'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { getStripeClient, getStripeConfig } from '@/lib/stripe-config'
import { requestLogger } from '@/lib/request-context'

const subOrgCache = new Map<string, string>()

async function resolveSubscriptionOrganization(
  stripeSubscriptionId: string,
  stripe?: Stripe
): Promise<string | null> {
  const cached = subOrgCache.get(stripeSubscriptionId)
  if (cached) return cached

  if (stripe) {
    try {
      const liveSub = await stripe.subscriptions.retrieve(stripeSubscriptionId)
      if (liveSub.metadata?.organizationId) {
        subOrgCache.set(stripeSubscriptionId, liveSub.metadata.organizationId)
        return liveSub.metadata.organizationId
      }
    } catch {
      // ignore
    }
  }

  // Fallback: iterate organizations using scoped withTenant (fully valid under RLS)
  const orgs = await db.organization.findMany({ select: { id: true } })
  for (const org of orgs) {
    const sub = await withTenant(org.id, (tx) =>
      tx.subscription.findFirst({
        where: { stripeSubscriptionId, organizationId: org.id },
        select: { organizationId: true },
      })
    )
    if (sub?.organizationId) {
      subOrgCache.set(stripeSubscriptionId, sub.organizationId)
      return sub.organizationId
    }
  }

  return null
}

export async function POST(request: Request) {
  try {
    const body = await request.text()
    const signature = request.headers.get('stripe-signature')

    if (!signature) {
      ;(await requestLogger({ route: 'webhooks/subscription' })).error(
        'Missing stripe-signature header'
      )
      return NextResponse.json({ error: 'Missing stripe-signature header' }, { status: 400 })
    }

    const config = await getStripeConfig()
    if (!config.webhookSecret) {
      ;(await requestLogger({ route: 'webhooks/subscription' })).error(
        'Webhook secret not configured in DB/env'
      )
      return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 500 })
    }

    let stripe: Stripe
    try {
      stripe = await getStripeClient()
    } catch (err) {
      ;(await requestLogger({ route: 'webhooks/subscription' })).error(
        'Failed to initialize Stripe client',
        { err }
      )
      return NextResponse.json({ error: 'Stripe configuration error' }, { status: 500 })
    }
    let event: Stripe.Event

    try {
      event = stripe.webhooks.constructEvent(body, signature, config.webhookSecret)
    } catch (err) {
      ;(await requestLogger({ route: 'webhooks/subscription' })).error('Invalid stripe signature', {
        err,
      })
      return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
    }

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session

        if (session.metadata?.type !== 'subscription') {
          return NextResponse.json({ received: true })
        }

        const organizationId = session.metadata.organizationId
        const plan = session.metadata.plan

        if (!organizationId || !plan) {
          ;(await requestLogger({ route: 'webhooks/subscription' })).error(
            'Missing metadata in checkout session'
          )
          return NextResponse.json({ error: 'Missing metadata' }, { status: 400 })
        }

        const subscriptionId =
          typeof session.subscription === 'string' ? session.subscription : session.subscription?.id

        if (!subscriptionId) {
          ;(await requestLogger({ route: 'webhooks/subscription' })).error(
            'No subscription ID in checkout session'
          )
          return NextResponse.json({ error: 'No subscription ID in session' }, { status: 400 })
        }

        // Fetch full subscription to get period dates
        const subscription = await stripe.subscriptions.retrieve(subscriptionId)

        // The price Stripe is charging decides the plan; the checkout's note
        // of it is the fallback for a price this install does not know.
        const summary = summariseStripeSubscription(subscription, config)
        const planKey = summary.plan ?? (isPricedPlan(plan) ? plan : null)
        if (!planKey) {
          ;(await requestLogger({ route: 'webhooks/subscription' })).error(
            'Checkout for an unknown plan',
            { plan }
          )
          return NextResponse.json({ error: 'Unknown plan' }, { status: 400 })
        }
        const extraUsersCount =
          summary.extraUsers ?? (parseInt(session.metadata?.extraUsers ?? '0', 10) || 0)

        const subscriptionPlan = await planRecordFor(planKey, config, summary.interval)

        const currentItem = subscription.items.data[0]
        // The status is Stripe's own, as customer.subscription.updated records
        // it. It used to be forced to "active" unless trialing, so a checkout
        // whose first payment was still incomplete unlocked the paid plan.

        const stripeCustomerId =
          typeof subscription.customer === 'string'
            ? subscription.customer
            : (subscription.customer?.id ?? null)

        await withTenant(organizationId, (tx) =>
          tx.subscription.upsert({
            where: { organizationId },
            create: {
              organizationId,
              planId: subscriptionPlan.id,
              stripeSubscriptionId: subscriptionId,
              stripeCustomerId,
              status: subscription.status,
              extraUsers: extraUsersCount,
              currentPeriodStart: currentItem?.current_period_start
                ? new Date(currentItem.current_period_start * 1000)
                : null,
              currentPeriodEnd: currentItem?.current_period_end
                ? new Date(currentItem.current_period_end * 1000)
                : null,
            },
            update: {
              planId: subscriptionPlan.id,
              stripeSubscriptionId: subscriptionId,
              stripeCustomerId,
              status: subscription.status,
              extraUsers: extraUsersCount,
              currentPeriodStart: currentItem?.current_period_start
                ? new Date(currentItem.current_period_start * 1000)
                : null,
              currentPeriodEnd: currentItem?.current_period_end
                ? new Date(currentItem.current_period_end * 1000)
                : null,
              cancelAtPeriodEnd: false,
            },
          })
        )

        // organization_members carries no policy, so this stays on the module
        // client; membership is what establishes an organisation in the first
        // place.
        const orgMember = await db.organizationMember.findFirst({
          where: { organizationId },
          select: { userId: true },
        })

        if (orgMember) {
          await withTenant(organizationId, (tx) =>
            tx.appSetting.upsert({
              where: { organizationId_key: { organizationId, key: 'license.plan' } },
              create: {
                organizationId,
                key: 'license.plan',
                value: planKey,
                userId: orgMember.userId,
              },
              update: { value: planKey },
            })
          )
        }

        break
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const subscription = event.data.object as Stripe.Subscription
        // Checkout sets subscription_data.metadata.organizationId, so the
        // event says which workshop it is about and the lookup can be scoped
        // to it. Without that the only key is Stripe's own id, which no
        // row-level policy can be compared against.
        const metaOrgId =
          subscription.metadata?.organizationId ??
          (await resolveSubscriptionOrganization(subscription.id, stripe))
        const existing = metaOrgId
          ? await withTenant(metaOrgId, (tx) =>
              tx.subscription.findFirst({
                where: { stripeSubscriptionId: subscription.id, organizationId: metaOrgId },
              })
            )
          : null

        if (!existing) {
          return NextResponse.json({ received: true })
        }

        // A plan or seat change made in Stripe's billing portal arrives only
        // as this event. It used to update the status and dates and nothing
        // else, so a workshop that moved plan kept the old plan's features --
        // paying for more and not getting it, or paying less and keeping it.
        const summary = summariseStripeSubscription(subscription, config)
        const planRecord = summary.plan
          ? await planRecordFor(summary.plan, config, summary.interval)
          : null
        const orgId = existing.organizationId
        const owner = summary.plan
          ? ((await db.organizationMember.findFirst({
              where: { organizationId: orgId, role: 'owner' },
              select: { userId: true },
            })) ??
            (await db.organizationMember.findFirst({
              where: { organizationId: orgId },
              select: { userId: true },
            })))
          : null

        await withTenant(orgId, async (tx) => {
          await tx.subscription.update({
            where: { stripeSubscriptionId: subscription.id },
            data: {
              status: subscription.status === 'active' ? 'active' : subscription.status,
              currentPeriodStart: summary.currentPeriodStart,
              currentPeriodEnd: summary.currentPeriodEnd,
              cancelAtPeriodEnd: subscription.cancel_at_period_end,
              ...(planRecord ? { planId: planRecord.id } : {}),
              ...(summary.extraUsers !== null ? { extraUsers: summary.extraUsers } : {}),
            },
          })
          if (summary.plan && owner) {
            await tx.appSetting.upsert({
              where: { organizationId_key: { organizationId: orgId, key: 'license.plan' } },
              create: {
                organizationId: orgId,
                key: 'license.plan',
                value: summary.plan,
                userId: owner.userId,
              },
              update: { value: summary.plan },
            })
          }
        })

        break
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription
        const metaOrgId =
          subscription.metadata?.organizationId ??
          (await resolveSubscriptionOrganization(subscription.id, stripe))
        const existing = metaOrgId
          ? await withTenant(metaOrgId, (tx) =>
              tx.subscription.findFirst({
                where: { stripeSubscriptionId: subscription.id, organizationId: metaOrgId },
                select: { organizationId: true },
              })
            )
          : null

        if (existing) {
          const orgId = existing.organizationId

          // organization_members carries no policy, so it stays on the module
          // client; everything else is this workshop's.
          const member = await db.organizationMember.findFirst({
            where: { organizationId: orgId },
            select: { userId: true },
          })

          await withTenant(orgId, async (tx) => {
            await tx.subscription.update({
              where: { stripeSubscriptionId: subscription.id },
              data: { status: 'canceled' },
            })

            // Downgrade license plan
            if (member) {
              await tx.appSetting.upsert({
                where: {
                  organizationId_key: { organizationId: orgId, key: 'license.plan' },
                },
                create: {
                  organizationId: orgId,
                  key: 'license.plan',
                  value: 'free',
                  userId: member.userId,
                },
                update: { value: 'free' },
              })
            }
          })
        }

        break
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice

        // Stripe v20+ uses invoice.parent.subscription_details for the new
        // billing model. Older live subscriptions send the subscription ID at
        // the top-level invoice.subscription field and invoice.parent is null.
        // We need to handle both to avoid silently dropping payment_failed events.
        const isNewBillingModel =
          invoice.parent != null && invoice.parent.type === 'subscription_details'

        const subscriptionDetails = isNewBillingModel ? invoice.parent!.subscription_details : null

        // Resolve the subscription ID: prefer the parent path (new model), then
        // fall back to the top-level field (legacy subscriptions).
        const rawSubscriptionId = isNewBillingModel
          ? subscriptionDetails?.subscription
          : (invoice as unknown as { subscription?: string | null }).subscription
        const subscriptionId = typeof rawSubscriptionId === 'string' ? rawSubscriptionId : null

        // Stripe copies the subscription's metadata onto the invoice at
        // finalization, so the organisation arrives with the event and this
        // needs no extra API call -- the same scoped path the two
        // customer.subscription.* cases above use, from a different field.
        // For legacy invoices metadata is not on the invoice; we fall back
        // to null and let the legacy lookup path below handle it.
        const metaOrgId = subscriptionDetails?.metadata?.organizationId ?? null

        if (subscriptionId) {
          const orgId = metaOrgId ?? (await resolveSubscriptionOrganization(subscriptionId, stripe))
          if (orgId) {
            await withTenant(orgId, async (tx) => {
              // updateMany, not findUnique-then-update: the read existed only
              // to decide whether to write, and a scoped updateMany answers
              // that with `count` in one statement. It also cannot update a
              // row belonging to another workshop, whatever id Stripe sent.
              await tx.subscription.updateMany({
                where: { stripeSubscriptionId: subscriptionId, organizationId: orgId },
                data: { status: 'past_due' },
              })
            })
          }
        }

        break
      }

      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as Stripe.Invoice

        const isNewBillingModel =
          invoice.parent != null && invoice.parent.type === 'subscription_details'

        const subscriptionDetails = isNewBillingModel ? invoice.parent!.subscription_details : null

        const rawSubscriptionId = isNewBillingModel
          ? subscriptionDetails?.subscription
          : (invoice as unknown as { subscription?: string | null }).subscription
        const subscriptionId = typeof rawSubscriptionId === 'string' ? rawSubscriptionId : null

        const metaOrgId = subscriptionDetails?.metadata?.organizationId ?? null

        if (subscriptionId) {
          try {
            const subscription = await stripe.subscriptions.retrieve(subscriptionId)
            const summary = summariseStripeSubscription(subscription, config)
            const planRecord = summary.plan
              ? await planRecordFor(summary.plan, config, summary.interval)
              : null
            const orgId =
              metaOrgId ?? (await resolveSubscriptionOrganization(subscriptionId, stripe))

            if (orgId) {
              const owner = summary.plan
                ? ((await db.organizationMember.findFirst({
                    where: { organizationId: orgId, role: 'owner' },
                    select: { userId: true },
                  })) ??
                  (await db.organizationMember.findFirst({
                    where: { organizationId: orgId },
                    select: { userId: true },
                  })))
                : null

              await withTenant(orgId, async (tx) => {
                await tx.subscription.updateMany({
                  where: { stripeSubscriptionId: subscriptionId, organizationId: orgId },
                  data: {
                    status: subscription.status === 'active' ? 'active' : subscription.status,
                    currentPeriodStart: summary.currentPeriodStart,
                    currentPeriodEnd: summary.currentPeriodEnd,
                    cancelAtPeriodEnd: subscription.cancel_at_period_end,
                    ...(planRecord ? { planId: planRecord.id } : {}),
                    ...(summary.extraUsers !== null ? { extraUsers: summary.extraUsers } : {}),
                  },
                })
                if (summary.plan && owner) {
                  await tx.appSetting.upsert({
                    where: { organizationId_key: { organizationId: orgId, key: 'license.plan' } },
                    create: {
                      organizationId: orgId,
                      key: 'license.plan',
                      value: summary.plan,
                      userId: owner.userId,
                    },
                    update: { value: summary.plan },
                  })
                }
              })
            }
          } catch (syncErr) {
            ;(await requestLogger({ route: 'webhooks/subscription' })).warn(
              'Failed to sync subscription on invoice.payment_succeeded',
              { subscriptionId, err: syncErr }
            )
          }
        }

        break
      }
    }

    return NextResponse.json({ received: true })
  } catch (error) {
    ;(await requestLogger({ route: 'webhooks/subscription' })).error('Webhook processing failed', {
      err: error,
    })
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: 500 })
  }
}
