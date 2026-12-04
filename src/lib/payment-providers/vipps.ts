import type { PaymentProvider, CheckoutRequest, CheckoutResult, VerifyResult } from './types'
import { Money } from '@/lib/money'
import { isDemoContext } from '@/lib/api-demo-guard'

const VIPPS_API_URL = 'https://api.vipps.no'
const VIPPS_TEST_API_URL = 'https://apitest.vipps.no'

interface VippsConfig {
  clientId: string
  clientSecret: string
  subscriptionKey: string
  merchantSerialNumber: string
  useTestMode: boolean
}

export class VippsProvider implements PaymentProvider {
  private config: VippsConfig
  private baseUrl: string

  constructor(config: VippsConfig) {
    this.config = config
    this.baseUrl = config.useTestMode ? VIPPS_TEST_API_URL : VIPPS_API_URL
  }

  private async getAccessToken(): Promise<string> {
    const res = await fetch(`${this.baseUrl}/accesstoken/get`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        'Ocp-Apim-Subscription-Key': this.config.subscriptionKey,
        'Merchant-Serial-Number': this.config.merchantSerialNumber,
      },
    })

    if (!res.ok) {
      throw new Error(`Vipps auth failed: ${res.status}`)
    }

    const data = await res.json()
    return data.access_token
  }

  /** An access token is only issued for valid credentials; nothing is created. */
  async validateCredentials(): Promise<void> {
    await this.getAccessToken()
  }

  async createCheckout(req: CheckoutRequest): Promise<CheckoutResult> {
    if (await isDemoContext(req.orgId)) {
      return {
        redirectUrl: req.successUrl,
        externalId: `demo-mock-vipps-${Date.now()}`,
      }
    }

    const accessToken = await this.getAccessToken()
    const reference = `inv-${req.serviceRecordId}-${Date.now()}`

    const res = await fetch(`${this.baseUrl}/epayment/v1/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        'Ocp-Apim-Subscription-Key': this.config.subscriptionKey,
        'Merchant-Serial-Number': this.config.merchantSerialNumber,
        'Idempotency-Key': reference,
      },
      body: JSON.stringify({
        amount: {
          currency: req.currency,
          value: Math.round(req.amount * 100),
        },
        paymentMethod: { type: 'WALLET' },
        reference,
        paymentDescription: `Invoice ${req.invoiceNumber}`,
        userFlow: 'WEB_REDIRECT',
        returnUrl: `${req.successUrl}?reference=${reference}`,
        metadata: {
          serviceRecordId: req.serviceRecordId,
          orgId: req.orgId,
        },
      }),
    })

    if (!res.ok) {
      const errorText = await res.text()
      throw new Error(`Vipps payment creation failed: ${res.status} ${errorText}`)
    }

    const data = await res.json()

    return {
      redirectUrl: data.redirectUrl,
      externalId: reference,
    }
  }

  async verifyPayment(externalId: string): Promise<VerifyResult | null> {
    try {
      const accessToken = await this.getAccessToken()

      const res = await fetch(`${this.baseUrl}/epayment/v1/payments/${externalId}`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Ocp-Apim-Subscription-Key': this.config.subscriptionKey,
          'Merchant-Serial-Number': this.config.merchantSerialNumber,
        },
      })

      if (!res.ok) return null

      const data = await res.json()
      const paid = data.state === 'AUTHORIZED' || data.state === 'CAPTURED'

      return {
        paid,
        // Vipps reports øre, an integer. If it ever reports something that is
        // not, BigInt throws, the catch below returns null and no payment is
        // recorded -- which is the right direction to fail in: better a
        // payment we have to chase than one recorded at the wrong amount.
        amount: Money.fromScaledInt(BigInt(data.amount?.value ?? 0) * 100n),
        reference: typeof data.reference === 'string' ? data.reference : undefined,
      }
    } catch {
      return null
    }
  }
}
