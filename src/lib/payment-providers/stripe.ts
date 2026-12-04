import Stripe from 'stripe'
import type { PaymentProvider, CheckoutRequest, CheckoutResult, VerifyResult } from './types'
import { Money } from '@/lib/money'
import { isDemoContext } from '@/lib/api-demo-guard'

export class StripeProvider implements PaymentProvider {
  private stripe: Stripe

  constructor(secretKey: string) {
    this.stripe = new Stripe(secretKey)
  }

  /**
   * Reading the balance needs a valid secret key and changes nothing. Someone
   * is waiting on the answer, so it gets one attempt and a short deadline.
   */
  async validateCredentials(): Promise<void> {
    await this.stripe.balance.retrieve({}, { timeout: 10_000, maxNetworkRetries: 0 })
  }

  async createCheckout(req: CheckoutRequest): Promise<CheckoutResult> {
    if (await isDemoContext(req.orgId)) {
      return {
        redirectUrl: req.successUrl,
        externalId: `demo-mock-stripe-${Date.now()}`,
      }
    }

    const session = await this.stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: req.currency.toLowerCase(),
            unit_amount: Math.round(req.amount * 100),
            product_data: {
              name: `Invoice ${req.invoiceNumber}`,
              description: req.description,
            },
          },
          quantity: 1,
        },
      ],
      metadata: {
        serviceRecordId: req.serviceRecordId,
        orgId: req.orgId,
        invoiceNumber: req.invoiceNumber,
      },
      success_url: `${req.successUrl}?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: req.cancelUrl,
    })

    if (!session.url) {
      throw new Error('Failed to create Stripe checkout session')
    }

    return {
      redirectUrl: session.url,
      externalId: session.id,
    }
  }

  async verifyPayment(externalId: string): Promise<VerifyResult | null> {
    if (externalId.startsWith('demo-mock-') || (await isDemoContext())) {
      return null
    }
    try {
      const session = await this.stripe.checkout.sessions.retrieve(externalId)
      return {
        paid: session.payment_status === 'paid',
        // Stripe reports integer minor units. Rescale rather than divide:
        // Stripe's scale is 2, Money's is 4.
        amount: Money.fromScaledInt(BigInt(session.amount_total ?? 0) * 100n),
      }
    } catch {
      return null
    }
  }
}
