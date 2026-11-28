import Stripe from 'stripe';
import { db } from '../src/lib/db';
import { withTenant } from '../src/lib/tenant-db';
import { getStripeClient } from '../src/lib/stripe-config';
import { logger } from '../src/lib/logger';

const log = logger.child({ script: 'backfill-stripe-metadata' });

/**
 * Backfill organizationId into metadata of existing Stripe subscriptions.
 * 
 * Subscriptions created before checkout set organizationId in subscription_data.metadata
 * only have Stripe's own subscription ID and no tenant declared.
 * This script iterates all organizations, inspects their subscriptions, and updates
 * the Stripe API metadata so webhooks can be deterministically scoped under RLS.
 */
async function main() {
  console.log('================================================================');
  console.log('WRMS PRO — STRIPE SUBSCRIPTION METADATA BACKFILL');
  console.log('================================================================\n');

  let stripe: Stripe;
  try {
    stripe = await getStripeClient();
  } catch (err) {
    console.warn('Stripe client not configured or disabled in current environment:', err);
    console.log('Skipping live Stripe API calls (safe in mock/test environment).');
    return;
  }

  const organizations = await db.organization.findMany({
    select: { id: true, name: true },
  });

  console.log(`Found ${organizations.length} organizations to inspect.`);
  let inspected = 0;
  let updated = 0;

  for (const org of organizations) {
    const sub = await withTenant(org.id, (tx) =>
      tx.subscription.findFirst({
        where: { organizationId: org.id },
        select: { id: true, stripeSubscriptionId: true, stripeCustomerId: true },
      })
    );

    if (!sub || !sub.stripeSubscriptionId) continue;
    inspected++;

    try {
      const stripeSub = await stripe.subscriptions.retrieve(sub.stripeSubscriptionId);
      if (!stripeSub.metadata?.organizationId) {
        console.log(`Updating Stripe subscription ${sub.stripeSubscriptionId} with organizationId: ${org.id} (${org.name})...`);
        await stripe.subscriptions.update(sub.stripeSubscriptionId, {
          metadata: {
            ...stripeSub.metadata,
            organizationId: org.id,
          },
        });
        updated++;
      } else {
        console.log(`Subscription ${sub.stripeSubscriptionId} already has organizationId metadata (${stripeSub.metadata.organizationId}).`);
      }
    } catch (apiErr) {
      log.error('Failed to sync Stripe subscription metadata', {
        organizationId: org.id,
        stripeSubscriptionId: sub.stripeSubscriptionId,
        err: apiErr,
      });
    }
  }

  console.log(`\nBackfill complete: inspected ${inspected} subscriptions, updated ${updated}.`);
}

main().catch((err) => {
  console.error('Fatal error in backfill script:', err);
  process.exit(1);
});
