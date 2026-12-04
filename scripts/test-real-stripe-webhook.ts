import { Client } from 'pg';
import crypto from 'node:crypto';

const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET;
if (!WEBHOOK_SECRET) {
  throw new Error('STRIPE_WEBHOOK_SECRET environment variable must be set to run this script.');
}
const APP_URL = 'http://localhost:3000';

function generateStripeSignature(payload: string, secret: string): string {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${payload}`)
    .digest('hex');
  return `t=${timestamp},v1=${signature}`;
}

async function main() {
  console.log('================================================================');
  console.log('WRMS PRO — REAL STRIPE WEBHOOK PROCESSING TEST (GAP G1)');
  console.log('================================================================');

  const adminUrl = 'postgresql://wrms:wrms@localhost:5432/wrms_disposable_full';
  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();

  const orgId = 'org-stripe-webhook-test';
  const ownerUserId = 'usr_stripe_test_owner';
  const stripeSubId = 'sub_real_test_xyz789';
  const stripeCustId = 'cus_real_test_abc123';

  try {
    // 1. Setup tenant & initial subscription state in DB
    console.log('\n[1/5] Setting up test tenant, owner user, and baseline subscription...');
    await admin.query(`
      INSERT INTO organizations (id, name, "createdAt", "updatedAt")
      VALUES ($1, 'Bondi Stripe Test Workshop', NOW(), NOW())
      ON CONFLICT (id) DO NOTHING;
    `, [orgId]);

    await admin.query(`
      INSERT INTO users (id, name, email, "emailVerified", "createdAt", "updatedAt")
      VALUES ($1, 'Stripe Owner', 'owner@bondistripe.com.au', true, NOW(), NOW())
      ON CONFLICT (id) DO NOTHING;
    `, [ownerUserId]);

    await admin.query(`
      INSERT INTO organization_members (id, "organizationId", "userId", role)
      VALUES ('mem_stripe_owner', $1, $2, 'owner')
      ON CONFLICT ("organizationId", "userId") DO NOTHING;
    `, [orgId, ownerUserId]);

    // Ensure starter plan exists
    const starterPriceId = 'price_1UD8CMK6a8gBhUsTer6fMWIJ';
    const largePriceId = 'price_1UD8EnK6a8gBhUsTL5aXoabI';

    const starterPlanRes = await admin.query(`
      INSERT INTO subscription_plans (id, name, price, interval, "maxMembers", "stripePriceId", "createdAt", "updatedAt")
      VALUES ('plan_starter_test', 'Starter', 85, 'month', 1, $1, NOW(), NOW())
      ON CONFLICT ("stripePriceId") DO UPDATE SET name = 'Starter'
      RETURNING id;
    `, [starterPriceId]);
    const starterPlanId = starterPlanRes.rows[0].id;

    await admin.query(`
      INSERT INTO subscription_plans (id, name, price, interval, "maxMembers", "stripePriceId", "createdAt", "updatedAt")
      VALUES ('plan_large_test', 'Large', 250, 'month', 15, $1, NOW(), NOW())
      ON CONFLICT ("stripePriceId") DO UPDATE SET name = 'Large';
    `, [largePriceId]);

    // Insert baseline subscription
    await admin.query(`
      DELETE FROM subscriptions WHERE "organizationId" = $1;
    `, [orgId]);

    await admin.query(`
      INSERT INTO subscriptions (
        id, "organizationId", "planId", "stripeSubscriptionId", "stripeCustomerId",
        status, "extraUsers", "currentPeriodStart", "currentPeriodEnd", "cancelAtPeriodEnd",
        "createdAt", "updatedAt"
      )
      VALUES (
        'sub_record_test', $1, $2, $3, $4,
        'trialing', 0, NOW(), NOW() + INTERVAL '14 days', false,
        NOW(), NOW()
      );
    `, [orgId, starterPlanId, stripeSubId, stripeCustId]);

    await admin.query(`
      INSERT INTO app_settings (id, "organizationId", "userId", key, value)
      VALUES ('set_plan_test', $1, $2, 'license.plan', 'starter')
      ON CONFLICT ("organizationId", key) DO UPDATE SET value = 'starter';
    `, [orgId, ownerUserId]);

    // Query BEFORE state
    const beforeSub = await admin.query(`
      SELECT "organizationId", "planId", "stripeSubscriptionId", status, "extraUsers", "currentPeriodStart", "currentPeriodEnd", "cancelAtPeriodEnd"
      FROM subscriptions WHERE "organizationId" = $1;
    `, [orgId]);
    const beforeSetting = await admin.query(`
      SELECT key, value FROM app_settings WHERE "organizationId" = $1 AND key = 'license.plan';
    `, [orgId]);

    console.log('--- Baseline State Before Webhooks ---');
    console.log('Subscription row:', beforeSub.rows[0]);
    console.log('License plan setting:', beforeSetting.rows[0]);

    // 2. Test Invalid Signature (Security Barrier)
    console.log('\n[2/5] Testing Webhook Signature Verification Security Barrier...');
    const fakePayload = JSON.stringify({ id: 'evt_probe_sig', type: 'test.probe' });
    const forgedSig = 't=1234567890,v1=badbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbad';

    const forgedRes = await fetch(`${APP_URL}/api/webhooks/subscription`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': forgedSig,
      },
      body: fakePayload,
    });
    const forgedStatus = forgedRes.status;
    const forgedBody = await forgedRes.json();
    console.log(`Forged signature HTTP status: ${forgedStatus}`, forgedBody);
    if (forgedStatus !== 400) {
      throw new Error(`Security vulnerability: forged signature was not rejected with 400! Got ${forgedStatus}`);
    }
    console.log('✓ Invalid signature successfully rejected with HTTP 400.');

    // 3. Test checkout.session.completed (signed)
    console.log('\n[3/5] Testing checkout.session.completed with HMAC-SHA256 signature...');
    const checkoutPayload = JSON.stringify({
      id: 'evt_test_checkout_001',
      object: 'event',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_abc123',
          object: 'checkout.session',
          metadata: {
            type: 'one_off_invoice',
            organizationId: orgId,
          },
        },
      },
    });

    const checkoutSig = generateStripeSignature(checkoutPayload, WEBHOOK_SECRET);
    const checkoutRes = await fetch(`${APP_URL}/api/webhooks/subscription`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': checkoutSig,
      },
      body: checkoutPayload,
    });
    const checkoutStatus = checkoutRes.status;
    const checkoutBody = await checkoutRes.json();
    console.log(`checkout.session.completed HTTP status: ${checkoutStatus}`, checkoutBody);
    if (checkoutStatus !== 200 || !checkoutBody.received) {
      throw new Error(`checkout.session.completed failed! Got status ${checkoutStatus}: ${JSON.stringify(checkoutBody)}`);
    }
    console.log('✓ checkout.session.completed successfully processed with HTTP 200 { received: true }.');

    // 4. Test customer.subscription.updated (Plan upgrade to Large + status: active)
    console.log('\n[4/5] Testing customer.subscription.updated (Plan upgrade & renewal)...');
    const periodStartSec = Math.floor(Date.now() / 1000);
    const periodEndSec = periodStartSec + 30 * 86400; // +30 days

    const updatePayload = JSON.stringify({
      id: 'evt_test_sub_update_002',
      object: 'event',
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: stripeSubId,
          object: 'subscription',
          status: 'active',
          cancel_at_period_end: false,
          metadata: {
            organizationId: orgId,
          },
          items: {
            object: 'list',
            data: [
              {
                id: 'si_test_large',
                price: {
                  id: largePriceId,
                },
                quantity: 1,
                current_period_start: periodStartSec,
                current_period_end: periodEndSec,
              },
            ],
          },
        },
      },
    });

    const updateSig = generateStripeSignature(updatePayload, WEBHOOK_SECRET);
    const updateRes = await fetch(`${APP_URL}/api/webhooks/subscription`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': updateSig,
      },
      body: updatePayload,
    });
    const updateStatus = updateRes.status;
    const updateBody = await updateRes.json();
    console.log(`customer.subscription.updated HTTP status: ${updateStatus}`, updateBody);
    if (updateStatus !== 200 || !updateBody.received) {
      throw new Error(`customer.subscription.updated failed! Got status ${updateStatus}: ${JSON.stringify(updateBody)}`);
    }

    // Query DB to verify subscription row mutation
    const afterUpdateSub = await admin.query(`
      SELECT "organizationId", "planId", "stripeSubscriptionId", status, "extraUsers", "currentPeriodStart", "currentPeriodEnd", "cancelAtPeriodEnd"
      FROM subscriptions WHERE "organizationId" = $1;
    `, [orgId]);
    const afterUpdateSetting = await admin.query(`
      SELECT key, value FROM app_settings WHERE "organizationId" = $1 AND key = 'license.plan';
    `, [orgId]);

    console.log('--- Database State After subscription.updated ---');
    console.log('Subscription row:', afterUpdateSub.rows[0]);
    console.log('License plan setting:', afterUpdateSetting.rows[0]);

    if (afterUpdateSub.rows[0].status !== 'active') {
      throw new Error(`Expected subscription status 'active', got '${afterUpdateSub.rows[0].status}'`);
    }
    if (afterUpdateSetting.rows[0].value !== 'large') {
      throw new Error(`Expected license.plan setting 'large', got '${afterUpdateSetting.rows[0].value}'`);
    }
    console.log('✓ customer.subscription.updated verified in database: status="active", license.plan="large".');

    // 5. Test customer.subscription.deleted (Cancellation)
    console.log('\n[5/5] Testing customer.subscription.deleted (Cancellation)...');
    const deletePayload = JSON.stringify({
      id: 'evt_test_sub_del_003',
      object: 'event',
      type: 'customer.subscription.deleted',
      data: {
        object: {
          id: stripeSubId,
          object: 'subscription',
          status: 'canceled',
          metadata: {
            organizationId: orgId,
          },
        },
      },
    });

    const deleteSig = generateStripeSignature(deletePayload, WEBHOOK_SECRET);
    const deleteRes = await fetch(`${APP_URL}/api/webhooks/subscription`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': deleteSig,
      },
      body: deletePayload,
    });
    const deleteStatus = deleteRes.status;
    const deleteBody = await deleteRes.json();
    console.log(`customer.subscription.deleted HTTP status: ${deleteStatus}`, deleteBody);
    if (deleteStatus !== 200 || !deleteBody.received) {
      throw new Error(`customer.subscription.deleted failed! Got status ${deleteStatus}: ${JSON.stringify(deleteBody)}`);
    }

    // Query DB to verify subscription row cancellation
    const afterDeleteSub = await admin.query(`
      SELECT "organizationId", "planId", "stripeSubscriptionId", status, "extraUsers", "cancelAtPeriodEnd"
      FROM subscriptions WHERE "organizationId" = $1;
    `, [orgId]);
    const afterDeleteSetting = await admin.query(`
      SELECT key, value FROM app_settings WHERE "organizationId" = $1 AND key = 'license.plan';
    `, [orgId]);

    console.log('--- Database State After subscription.deleted ---');
    console.log('Subscription row:', afterDeleteSub.rows[0]);
    console.log('License plan setting:', afterDeleteSetting.rows[0]);

    if (afterDeleteSub.rows[0].status !== 'canceled') {
      throw new Error(`Expected subscription status 'canceled', got '${afterDeleteSub.rows[0].status}'`);
    }
    if (afterDeleteSetting.rows[0].value !== 'free') {
      throw new Error(`Expected license.plan setting 'free', got '${afterDeleteSetting.rows[0].value}'`);
    }
    console.log('✓ customer.subscription.deleted verified in database: status="canceled", license.plan="free".');

    console.log('\n================================================================');
    console.log('STRIPE SIGNED WEBHOOK PROCESSING: GAP G1 FULLY CLOSED');
    console.log('- HMAC-SHA256 Signature Verification: VERIFIED');
    console.log('- Forged Signature 400 Rejection:    VERIFIED');
    console.log('- checkout.session.completed:       HTTP 200');
    console.log('- customer.subscription.updated:     HTTP 200 -> status: active, plan: large');
    console.log('- customer.subscription.deleted:     HTTP 200 -> status: canceled, plan: free');
    console.log('================================================================');
  } finally {
    // Cleanup test fixtures
    await admin.query(`DELETE FROM subscriptions WHERE "organizationId" = $1;`, [orgId]);
    await admin.query(`DELETE FROM app_settings WHERE "organizationId" = $1;`, [orgId]);
    await admin.query(`DELETE FROM organization_members WHERE "organizationId" = $1;`, [orgId]);
    await admin.query(`DELETE FROM organizations WHERE id = $1;`, [orgId]);
    await admin.query(`DELETE FROM users WHERE id = $1;`, [ownerUserId]);
    await admin.end();
  }
}

main().catch((err) => {
  console.error('Stripe webhook test failed:', err);
  process.exit(1);
});
