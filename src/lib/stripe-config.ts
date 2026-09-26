import Stripe from "stripe";
import { db } from "./db";

export type StripeConfig = {
  secretKey: string;
  webhookSecret: string;
  starterPriceId: string;
  smallPriceId: string;
  teamPriceId: string;
  largePriceId: string;
  extraUserPriceId: string;
  smsPriceId: string;
  /**
   * Yearly prices. Optional: annual billing is offered only once all four
   * plan prices are set (see annualBillingAvailable), so a workshop is never
   * shown a price it cannot buy.
   */
  starterAnnualPriceId: string;
  smallAnnualPriceId: string;
  teamAnnualPriceId: string;
  largeAnnualPriceId: string;
  /** Extra seats on a yearly subscription; Stripe cannot mix intervals. */
  extraUserAnnualPriceId: string;
};

/**
 * Read Stripe configuration from DB (system_settings), falling back to env vars.
 * The active mode is determined by the `stripe.mode` setting (default: env
 * STRIPE_MODE or "live").
 */
export async function getStripeConfig(): Promise<StripeConfig> {
  const rows = await db.systemSetting.findMany({
    where: { key: { startsWith: "stripe." } },
  });

  const map = new Map<string, string>();
  for (const row of rows) {
    if (row.value) map.set(row.key, row.value);
  }

  const mode =
    map.get("stripe.mode") || process.env.STRIPE_MODE || "live";

  const secretKey =
    map.get(`stripe.${mode}.secretKey`) ||
    process.env.STRIPE_SECRET_KEY ||
    "";

  const webhookSecret =
    map.get(`stripe.${mode}.webhookSecret`) ||
    process.env.STRIPE_WEBHOOK_SECRET ||
    "";

  const starterPriceId =
    map.get(`stripe.${mode}.starterPriceId`) ||
    process.env.STRIPE_STARTER_PRICE_ID ||
    "";

  const smallPriceId =
    map.get(`stripe.${mode}.smallPriceId`) ||
    process.env.STRIPE_SMALL_PRICE_ID ||
    "";

  const teamPriceId =
    map.get(`stripe.${mode}.teamPriceId`) ||
    process.env.STRIPE_TEAM_PRICE_ID ||
    "";

  const largePriceId =
    map.get(`stripe.${mode}.largePriceId`) ||
    process.env.STRIPE_LARGE_PRICE_ID ||
    "";

  const extraUserPriceId =
    map.get(`stripe.${mode}.extraUserPriceId`) ||
    process.env.STRIPE_EXTRA_USER_PRICE_ID ||
    "";

  const smsPriceId =
    map.get(`stripe.${mode}.smsPriceId`) ||
    process.env.STRIPE_SMS_PRICE_ID ||
    "";

  // Each variable is named in full so check:env can see it is read.
  const setting = (key: string) => map.get(`stripe.${mode}.${key}`);

  return {
    starterAnnualPriceId:
      setting("starterAnnualPriceId") || process.env.STRIPE_STARTER_ANNUAL_PRICE_ID || "",
    smallAnnualPriceId:
      setting("smallAnnualPriceId") || process.env.STRIPE_SMALL_ANNUAL_PRICE_ID || "",
    teamAnnualPriceId:
      setting("teamAnnualPriceId") || process.env.STRIPE_TEAM_ANNUAL_PRICE_ID || "",
    largeAnnualPriceId:
      setting("largeAnnualPriceId") || process.env.STRIPE_LARGE_ANNUAL_PRICE_ID || "",
    extraUserAnnualPriceId:
      setting("extraUserAnnualPriceId") || process.env.STRIPE_EXTRA_USER_ANNUAL_PRICE_ID || "",
    secretKey,
    webhookSecret,
    starterPriceId,
    smallPriceId,
    teamPriceId,
    largePriceId,
    extraUserPriceId,
    smsPriceId,
  };
}

/**
 * Create a Stripe client using DB-driven config.
 * A new instance is created on every call so key changes take effect immediately.
 */
export async function getStripeClient(): Promise<Stripe> {
  const config = await getStripeConfig();
  if (!config.secretKey) {
    throw new Error("Stripe secret key is not configured");
  }
  return new Stripe(config.secretKey);
}
