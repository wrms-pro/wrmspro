import { NextResponse } from 'next/server'
import Stripe from 'stripe'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { Money } from '@/lib/money'
import { columnFromMoney } from '@/lib/money-prisma'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { requestLogger } from '@/lib/request-context'
import { downgradeExpiredSubscription } from '@/lib/features'

export async function POST(request: Request) {
  try {
    const body = await request.text()
    const signature = request.headers.get('stripe-signature')

    // Parse the raw body without trusting it — only to discover which org this
    // webhook targets, so we can load that org's Stripe credentials. Nothing
    // from this unverified payload is trusted for recording a payment.
    let unverifiedEvent: Stripe.Event
    try {
      unverifiedEvent = JSON.parse(body) as Stripe.Event
    } catch {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
    }

    if (
      unverifiedEvent.type === 'customer.subscription.updated' ||
      unverifiedEvent.type === 'customer.subscription.deleted'
    ) {
      const subscription = (unverifiedEvent.data as Stripe.Event.Data).object as Stripe.Subscription
      const routingOrgId = subscription.metadata?.organizationId ?? subscription.metadata?.orgId

      // Find subscription in DB
      let subRecord = routingOrgId
        ? await withTenant(routingOrgId, (tx) =>
            tx.subscription.findFirst({
              where: { stripeSubscriptionId: subscription.id, organizationId: routingOrgId },
            })
          )
        : null

      if (!subRecord) {
        const orgs = await db.organization.findMany({ select: { id: true } })
        for (const org of orgs) {
          const s = await withTenant(org.id, (tx) =>
            tx.subscription.findFirst({
              where: { stripeSubscriptionId: subscription.id, organizationId: org.id },
            })
          )
          if (s) {
            subRecord = s
            break
          }
        }
      }

      if (subRecord) {
        const isEndedWithoutPayment =
          subscription.status === 'canceled' ||
          subscription.status === 'unpaid' ||
          subscription.status === 'past_due' ||
          subscription.status === 'incomplete_expired' ||
          (subscription.status === 'trialing' &&
            subscription.trial_end != null &&
            Date.now() >= subscription.trial_end * 1000)

        if (isEndedWithoutPayment) {
          await downgradeExpiredSubscription(subRecord.id, subRecord.organizationId)
        }
      }

      return NextResponse.json({ received: true })
    }

    if (unverifiedEvent.type !== 'checkout.session.completed') {
      return NextResponse.json({ received: true })
    }

    const unverifiedSession = (unverifiedEvent.data as Stripe.Event.Data)
      .object as Stripe.Checkout.Session
    const routingOrgId = unverifiedSession.metadata?.orgId
    const unverifiedSessionId = unverifiedSession.id

    if (!routingOrgId || !unverifiedSessionId) {
      return NextResponse.json({ error: 'Missing metadata' }, { status: 400 })
    }

    // The organisation comes from the unverified payload, and is used only to
    // decide whose credentials to load -- the same thing it did before. What
    // it now also does is scope the read, so a forged org id reads that org's
    // settings or nothing, never across.
    //
    // One query rather than two: these were awaited together, but inside a
    // transaction that buys nothing -- one connection runs one statement at a
    // time -- and app_settings is unique on (organizationId, key).
    const credentials = await withTenant(routingOrgId, (tx) =>
      tx.appSetting.findMany({
        where: {
          organizationId: routingOrgId,
          key: {
            in: [
              SETTING_KEYS.PAYMENT_STRIPE_WEBHOOK_SECRET,
              SETTING_KEYS.PAYMENT_STRIPE_SECRET_KEY,
            ],
          },
        },
        select: { key: true, value: true },
      })
    )
    const settingValue = (key: string) => credentials.find((c) => c.key === key)?.value
    const webhookSecret = settingValue(SETTING_KEYS.PAYMENT_STRIPE_WEBHOOK_SECRET)
    const secretKey = settingValue(SETTING_KEYS.PAYMENT_STRIPE_SECRET_KEY)

    if (!secretKey) {
      return NextResponse.json({ error: 'Stripe not configured for this org' }, { status: 400 })
    }

    const stripe = new Stripe(secretKey)

    // Establish an AUTHENTIC session object. Two trust paths, never the body:
    //  - webhook secret configured → verify the signature over the raw body;
    //  - no webhook secret → re-fetch the session straight from Stripe with the
    //    org's secret key. A forged session id will not resolve to a paid
    //    session in the org's own Stripe account, so forgery is closed either
    //    way while real payments keep recording.
    let session: Stripe.Checkout.Session

    if (webhookSecret) {
      if (!signature) {
        return NextResponse.json({ error: 'Missing stripe-signature header' }, { status: 400 })
      }
      let event: Stripe.Event
      try {
        event = stripe.webhooks.constructEvent(body, signature, webhookSecret)
      } catch {
        return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
      }
      if (event.type !== 'checkout.session.completed') {
        return NextResponse.json({ received: true })
      }
      session = event.data.object as Stripe.Checkout.Session
    } else {
      try {
        session = await stripe.checkout.sessions.retrieve(unverifiedSessionId)
      } catch {
        return NextResponse.json({ error: 'Unknown session' }, { status: 400 })
      }
    }

    // From here on `session` is authentic; read every field from it.
    const orgId = session.metadata?.orgId
    const serviceRecordId = session.metadata?.serviceRecordId

    if (!orgId || !serviceRecordId) {
      return NextResponse.json({ error: 'Missing metadata' }, { status: 400 })
    }

    // Verify the session is actually paid
    if (session.payment_status !== 'paid') {
      return NextResponse.json({ received: true })
    }

    // One transaction for the check and the write. It does not close the race
    // on its own -- that needs the unique index in
    // prisma/manual/payment-external-id-unique.sql, and the Payment model says
    // why it is not in the schema -- but it does stop the two halves being
    // separated by a network round trip's worth of time.
    //
    // The record is fetched scoped rather than by id and compared afterwards:
    // `orgId` here comes from the authenticated session's metadata.
    await withTenant(orgId, async (tx) => {
      const existing = await tx.payment.findFirst({
        where: { externalId: session.id },
      })
      if (existing) return

      const record = await tx.serviceRecord.findFirst({
        where: { id: serviceRecordId, organizationId: orgId },
        select: { id: true },
      })
      if (!record) return

      await tx.payment.create({
        data: {
          // Stripe amounts are integer minor units. `/ 100` turns an exact
          // integer into a double that is a hair off the value it names --
          // 1234 / 100 is not exactly 12.34 -- and this column is money.
          // Rescale the integer instead: Stripe's scale is 2, Money's is 4.
          amount: columnFromMoney(Money.fromScaledInt(BigInt(session.amount_total ?? 0) * 100n)),
          method: 'stripe',
          provider: 'stripe',
          externalId: session.id,
          serviceRecordId,
        },
      })
    })

    return NextResponse.json({ received: true })
  } catch (error) {
    ;(await requestLogger({ route: 'webhooks/stripe' })).error('Webhook processing failed', {
      err: error,
    })
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: 500 })
  }
}
