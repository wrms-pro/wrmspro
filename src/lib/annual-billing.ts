/**
 * Whether the public site may advertise annual billing.
 *
 * The home and pricing pages used to show yearly prices ("Save 20%") that
 * checkout could not sell -- every subscription was monthly. They now show
 * them only once all four yearly Stripe prices are configured.
 *
 * Read from the environment rather than the database: those pages are cached
 * marketing pages and must not query per request. Settings in the admin
 * database alone therefore do not switch the public pages on; set the four
 * STRIPE_*_ANNUAL_PRICE_ID variables in Amplify.
 */
export function annualBillingAdvertised(): boolean {
  return [
    process.env.STRIPE_STARTER_ANNUAL_PRICE_ID,
    process.env.STRIPE_SMALL_ANNUAL_PRICE_ID,
    process.env.STRIPE_TEAM_ANNUAL_PRICE_ID,
    process.env.STRIPE_LARGE_ANNUAL_PRICE_ID,
  ].every(Boolean)
}
