/**
 * A workshop pays for exactly one subscription and gets the plan it pays for.
 *
 *  - checkout for a workshop that already has a live subscription changes
 *    plan on it (confirmed on Stripe's page) and never creates a second one;
 *    when Stripe cannot show that page, it refuses rather than bill twice;
 *  - only a workshop's first subscription gets the free trial, and a returning
 *    workshop is billed to its existing Stripe customer;
 *  - a plan or seat change made in Stripe's billing portal is recorded, under
 *    a plan name that grants the plan.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stripe = {
  subscriptions: { retrieve: vi.fn() },
  checkout: { sessions: { create: vi.fn() } },
  billingPortal: { sessions: { create: vi.fn() } },
  webhooks: { constructEvent: vi.fn() },
}

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: vi.fn() } } }))
vi.mock('next/headers', () => ({ headers: vi.fn().mockResolvedValue(new Headers()) }))
vi.mock('@/lib/cached-session', () => ({ getCachedSession: vi.fn(), getCachedMembership: vi.fn() }))
vi.mock('@/lib/request-context', () => ({
  requestLogger: vi.fn().mockResolvedValue({ error: vi.fn(), warn: vi.fn(), info: vi.fn() }),
}))
vi.mock('@/lib/db', () => ({
  db: {
    subscription: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    subscriptionPlan: { upsert: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    organizationMember: { findFirst: vi.fn() },
    appSetting: { upsert: vi.fn() },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))
vi.mock('@/lib/stripe-config', () => ({ getStripeConfig: vi.fn(), getStripeClient: vi.fn() }))

import { auth } from '@/lib/auth'
import { getCachedMembership } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { getStripeClient, getStripeConfig } from '@/lib/stripe-config'
import { POST as checkout } from '@/app/api/protected/subscription/checkout/route'
import { POST as webhook } from '@/app/api/webhooks/subscription/route'
import {
  annualBillingAvailable,
  planAndIntervalForPriceId,
  planForPriceId,
  summariseStripeSubscription,
} from '@/lib/subscription-plans'

const CONFIG = {
  secretKey: 'sk_test',
  webhookSecret: 'whsec_test',
  starterPriceId: 'price_starter',
  smallPriceId: 'price_small',
  teamPriceId: 'price_team',
  largePriceId: 'price_large',
  extraUserPriceId: 'price_extra',
  smsPriceId: 'price_sms',
  starterAnnualPriceId: '',
  smallAnnualPriceId: '',
  teamAnnualPriceId: '',
  largeAnnualPriceId: '',
  extraUserAnnualPriceId: '',
}

const ANNUAL_CONFIG = {
  ...CONFIG,
  starterAnnualPriceId: 'price_starter_y',
  smallAnnualPriceId: 'price_small_y',
  teamAnnualPriceId: 'price_team_y',
  largeAnnualPriceId: 'price_large_y',
  extraUserAnnualPriceId: 'price_extra_y',
}

const checkoutRequest = (plan: string, extra: Record<string, unknown> = {}) =>
  new Request('http://localhost/api/protected/subscription/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan, extraUsers: 0, ...extra }),
  })

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  vi.mocked(getStripeConfig).mockResolvedValue(CONFIG as never)
  vi.mocked(getStripeClient).mockResolvedValue(stripe as never)
  vi.mocked(auth.api.getSession).mockResolvedValue({
    user: { id: 'user-1', email: 'owner@example.com' },
  } as never)
  vi.mocked(getCachedMembership).mockResolvedValue({
    organizationId: 'org-1',
    role: 'owner',
  } as never)
  stripe.checkout.sessions.create.mockResolvedValue({ url: 'https://checkout.stripe.test/new' })
  stripe.billingPortal.sessions.create.mockResolvedValue({
    url: 'https://billing.stripe.test/confirm',
  })
})

describe('checkout', () => {
  it('changes plan on a live subscription instead of starting a second one', async () => {
    vi.mocked(db.subscription.findUnique).mockResolvedValue({
      stripeSubscriptionId: 'sub_1',
      stripeCustomerId: 'cus_1',
      status: 'active',
    } as never)
    stripe.subscriptions.retrieve.mockResolvedValue({
      id: 'sub_1',
      status: 'active',
      customer: 'cus_1',
      items: {
        data: [
          { id: 'si_extra', price: { id: 'price_extra' } },
          { id: 'si_base', price: { id: 'price_team' } },
        ],
      },
    })

    const res = await checkout(checkoutRequest('large'))
    expect(await res.json()).toEqual({ url: 'https://billing.stripe.test/confirm' })
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled()
    // The plan's item is swapped -- not the extra-seat item listed first.
    expect(stripe.billingPortal.sessions.create.mock.calls[0][0]).toMatchObject({
      customer: 'cus_1',
      flow_data: {
        type: 'subscription_update_confirm',
        subscription_update_confirm: {
          subscription: 'sub_1',
          items: [{ id: 'si_base', price: 'price_large', quantity: 1 }],
        },
      },
    })
  })

  it('refuses rather than bill twice when Stripe cannot confirm a plan change', async () => {
    vi.mocked(db.subscription.findUnique).mockResolvedValue({
      stripeSubscriptionId: 'sub_1',
      stripeCustomerId: 'cus_1',
      status: 'trialing',
    } as never)
    stripe.subscriptions.retrieve.mockResolvedValue({
      id: 'sub_1',
      status: 'trialing',
      customer: 'cus_1',
      items: { data: [{ id: 'si_base', price: { id: 'price_small' } }] },
    })
    stripe.billingPortal.sessions.create.mockRejectedValue(
      new Error('subscription_update is disabled')
    )

    const res = await checkout(checkoutRequest('team'))
    expect(res.status).toBe(409)
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled()
  })

  it('gives the trial only to a first subscription', async () => {
    vi.mocked(db.subscription.findUnique).mockResolvedValue(null as never)
    await checkout(checkoutRequest('starter'))
    const first = stripe.checkout.sessions.create.mock.calls[0][0]
    expect(first.subscription_data.trial_period_days).toBeGreaterThan(0)
    expect(first.customer_email).toBe('owner@example.com')

    stripe.checkout.sessions.create.mockClear()
    vi.mocked(db.subscription.findUnique).mockResolvedValue({
      stripeSubscriptionId: 'sub_old',
      stripeCustomerId: 'cus_1',
      status: 'canceled',
    } as never)
    await checkout(checkoutRequest('starter'))
    const returning = stripe.checkout.sessions.create.mock.calls[0][0]
    expect(returning.subscription_data.trial_period_days).toBeUndefined()
    expect(returning.customer).toBe('cus_1')
    expect(returning.customer_email).toBeUndefined()
  })

  it('keeps only the days left on a trial started without a card', async () => {
    const trialEnd = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)
    vi.mocked(db.subscription.findUnique).mockResolvedValue({
      stripeSubscriptionId: null,
      stripeCustomerId: null,
      status: 'trialing',
      currentPeriodEnd: trialEnd,
    } as never)
    await checkout(checkoutRequest('starter'))
    const data = stripe.checkout.sessions.create.mock.calls[0][0].subscription_data
    expect(data.trial_period_days).toBeUndefined()
    expect(data.trial_end).toBe(Math.floor(trialEnd.getTime() / 1000))
  })

  it('gives no second trial once the card-free trial has run out', async () => {
    vi.mocked(db.subscription.findUnique).mockResolvedValue({
      stripeSubscriptionId: null,
      stripeCustomerId: null,
      status: 'trialing',
      currentPeriodEnd: new Date(Date.now() - 24 * 60 * 60 * 1000),
    } as never)
    await checkout(checkoutRequest('starter'))
    const data = stripe.checkout.sessions.create.mock.calls[0][0].subscription_data
    expect(data.trial_period_days).toBeUndefined()
    expect(data.trial_end).toBeUndefined()
  })
})

describe('subscription webhook: customer.subscription.updated', () => {
  it('records a plan and seat change made in the billing portal', async () => {
    stripe.webhooks.constructEvent.mockReturnValue({
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_1',
          status: 'active',
          cancel_at_period_end: false,
          metadata: { organizationId: 'org-1' },
          items: {
            data: [
              {
                id: 'si_base',
                price: { id: 'price_large' },
                quantity: 1,
                current_period_start: 1_700_000_000,
                current_period_end: 1_702_592_000,
              },
              { id: 'si_extra', price: { id: 'price_extra' }, quantity: 3 },
            ],
          },
        },
      },
    })
    vi.mocked(db.subscription.findFirst).mockResolvedValue({ organizationId: 'org-1' } as never)
    vi.mocked(db.subscriptionPlan.upsert).mockResolvedValue({ id: 'plan-large' } as never)
    vi.mocked(db.organizationMember.findFirst).mockResolvedValue({ userId: 'user-1' } as never)

    const res = await webhook(
      new Request('http://localhost/api/webhooks/subscription', {
        method: 'POST',
        headers: { 'stripe-signature': 'sig' },
        body: '{}',
      })
    )
    expect(res.status).toBe(200)
    expect(vi.mocked(db.subscriptionPlan.upsert).mock.calls[0][0]).toMatchObject({
      where: { stripePriceId: 'price_large' },
      create: { name: 'Large' },
    })
    expect(vi.mocked(db.subscription.update).mock.calls[0][0]).toMatchObject({
      where: { stripeSubscriptionId: 'sub_1' },
      data: { planId: 'plan-large', extraUsers: 3, status: 'active' },
    })
    expect(vi.mocked(db.appSetting.upsert).mock.calls[0][0]).toMatchObject({
      where: { organizationId_key: { organizationId: 'org-1', key: 'license.plan' } },
      update: { value: 'large' },
    })
  })
})

describe('subscription-plans', () => {
  it('maps prices to plans, and nothing else', () => {
    expect(planForPriceId('price_team', CONFIG)).toBe('team')
    expect(planForPriceId('price_extra', CONFIG)).toBeNull()
    expect(planForPriceId(undefined, CONFIG)).toBeNull()
  })

  it('reads the plan from the base item wherever it is listed', () => {
    const summary = summariseStripeSubscription(
      {
        items: {
          data: [
            { price: { id: 'price_extra' }, quantity: 2 },
            { price: { id: 'price_small' }, quantity: 1 },
          ],
        },
      } as never,
      CONFIG
    )
    expect(summary).toMatchObject({ plan: 'small', extraUsers: 2 })
  })
})

describe('annual billing', () => {
  it('is refused until every yearly price is configured', async () => {
    vi.mocked(db.subscription.findUnique).mockResolvedValue(null as never)
    const res = await checkout(checkoutRequest('team', { interval: 'year' }))
    expect(res.status).toBe(400)
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled()
    expect(annualBillingAvailable(CONFIG as never)).toBe(false)
    expect(annualBillingAvailable(ANNUAL_CONFIG as never)).toBe(true)
  })

  it('checks out the yearly plan and yearly seats together', async () => {
    vi.mocked(getStripeConfig).mockResolvedValue(ANNUAL_CONFIG as never)
    vi.mocked(db.subscription.findUnique).mockResolvedValue(null as never)
    await checkout(checkoutRequest('team', { interval: 'year', extraUsers: 2 }))
    const session = stripe.checkout.sessions.create.mock.calls[0][0]
    expect(session.line_items).toEqual([
      { price: 'price_team_y', quantity: 1 },
      { price: 'price_extra_y', quantity: 2 },
    ])
    expect(session.metadata).toMatchObject({ plan: 'team', interval: 'year' })
  })

  it('rejects an unknown billing interval', async () => {
    const res = await checkout(checkoutRequest('team', { interval: 'weekly' }))
    expect(res.status).toBe(400)
  })

  it('moves extra seats with the plan when a workshop switches to yearly', async () => {
    vi.mocked(getStripeConfig).mockResolvedValue(ANNUAL_CONFIG as never)
    vi.mocked(db.subscription.findUnique).mockResolvedValue({
      stripeSubscriptionId: 'sub_1',
      stripeCustomerId: 'cus_1',
      status: 'active',
    } as never)
    stripe.subscriptions.retrieve.mockResolvedValue({
      id: 'sub_1',
      status: 'active',
      customer: 'cus_1',
      items: {
        data: [
          { id: 'si_base', price: { id: 'price_small' }, quantity: 1 },
          { id: 'si_seats', price: { id: 'price_extra' }, quantity: 3 },
        ],
      },
    })

    await checkout(checkoutRequest('small', { interval: 'year' }))
    expect(
      stripe.billingPortal.sessions.create.mock.calls[0][0].flow_data.subscription_update_confirm
        .items
    ).toEqual([
      { id: 'si_base', price: 'price_small_y', quantity: 1 },
      { id: 'si_seats', price: 'price_extra_y', quantity: 3 },
    ])
  })

  it('records a yearly subscription as a yearly plan that still grants the plan', async () => {
    vi.mocked(getStripeConfig).mockResolvedValue(ANNUAL_CONFIG as never)
    expect(planAndIntervalForPriceId('price_large_y', ANNUAL_CONFIG as never)).toEqual({
      plan: 'large',
      interval: 'year',
    })
    stripe.webhooks.constructEvent.mockReturnValue({
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_1',
          status: 'active',
          cancel_at_period_end: false,
          metadata: { organizationId: 'org-1' },
          items: { data: [{ id: 'si_base', price: { id: 'price_large_y' }, quantity: 1 }] },
        },
      },
    })
    vi.mocked(db.subscription.findFirst).mockResolvedValue({ organizationId: 'org-1' } as never)
    vi.mocked(db.subscriptionPlan.upsert).mockResolvedValue({ id: 'plan-large-y' } as never)
    vi.mocked(db.organizationMember.findFirst).mockResolvedValue({ userId: 'user-1' } as never)

    await webhook(
      new Request('http://localhost/api/webhooks/subscription', {
        method: 'POST',
        headers: { 'stripe-signature': 'sig' },
        body: '{}',
      })
    )
    expect(vi.mocked(db.subscriptionPlan.upsert).mock.calls[0][0]).toMatchObject({
      where: { stripePriceId: 'price_large_y' },
      create: { name: 'Large', interval: 'year' },
    })
    expect(vi.mocked(db.appSetting.upsert).mock.calls[0][0]).toMatchObject({
      update: { value: 'large' },
    })
  })
})
