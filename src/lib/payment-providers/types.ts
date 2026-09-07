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
}

export interface PaymentProvider {
  createCheckout(req: CheckoutRequest): Promise<CheckoutResult>;
  verifyPayment(externalId: string): Promise<VerifyResult | null>;
}
