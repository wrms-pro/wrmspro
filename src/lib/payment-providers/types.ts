import type { Money } from "@/lib/money";

export interface CheckoutRequest {
  amount: number;
  currency: string;
  invoiceNumber: string;
  description: string;
  successUrl: string;
  cancelUrl: string;
  serviceRecordId: string;
  orgId: string;
}

export interface CheckoutResult {
  redirectUrl: string;
  externalId: string;
}

export interface VerifyResult {
  paid: boolean;
  /**
   * What the provider says was paid, exactly.
   *
   * `number` before, which meant every implementation reached this shape
   * through a float: Stripe and Vipps by dividing an integer count of minor
   * units by 100, PayPal by parseFloat on a decimal string. The value is then
   * written straight into a Decimal(19,4) column, so the rounding error is not
   * transient -- it is what the customer's payment record says forever.
   */
  amount: Money;
  /**
   * The reference this application attached when it created the payment --
   * PayPal's `custom_id`, Vipps's `reference` -- as read back from the
   * provider's own API, not from anything a caller sent us.
   *
   * A webhook body is an unauthenticated POST. Both webhooks used to take the
   * record to credit from that body and ask the provider only "is this order
   * paid?", so a customer who had paid their own invoice could replay the
   * callback naming somebody else's, and the provider would truthfully say
   * yes. The webhook now requires the body's binding to equal this one.
   * Undefined when the provider did not return it, which the webhook treats
   * as unverifiable.
   */
  reference?: string;
}

export interface PaymentProvider {
  createCheckout(req: CheckoutRequest): Promise<CheckoutResult>;
  verifyPayment(externalId: string): Promise<VerifyResult | null>;
  /**
   * Prove the saved credentials work, with a read-only call that charges and
   * creates nothing. Throws when the provider rejects them.
   */
  validateCredentials(): Promise<void>;
}
