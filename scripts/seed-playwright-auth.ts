import { Client } from 'pg';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';

function signCookieValue(value: string, secret: string): string {
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(value);
  const signature = hmac.digest('base64');
  return encodeURIComponent(`${value}.${signature}`);
}

async function seed() {
  const envContent = fs.readFileSync('.env', 'utf8');
  const secretMatch = envContent.match(/BETTER_AUTH_SECRET=["']?([^"'\r\n]+)["']?/);
  const authSecret = secretMatch ? secretMatch[1].trim() : process.env.BETTER_AUTH_SECRET || '';
  if (!authSecret) {
    throw new Error('BETTER_AUTH_SECRET not found in .env or environment');
  }

  const connectionString = process.env.DATABASE_URL || 'postgresql://wrms:wrms@localhost:5432/wrms_disposable_full';
  console.log(`Connecting to ${connectionString}...`);
  const client = new Client({ connectionString });
  await client.connect();

  try {
    // Check existing test user or create one
    const email = 'e2e-mechanic@wrmspro.com.au';
    let userRes = await client.query('SELECT id, name, email FROM users WHERE email = $1', [email]);
    let userId: string;

    if (userRes.rows.length === 0) {
      userId = `usr_e2e_${crypto.randomUUID().slice(0, 8)}`;
      await client.query(`
        INSERT INTO users (id, name, email, "emailVerified", "createdAt", "updatedAt")
        VALUES ($1, 'E2E Head Mechanic', $2, true, NOW(), NOW())
      `, [userId, email]);
      console.log(`Created user ${userId} (${email})`);
    } else {
      userId = userRes.rows[0].id;
      console.log(`Found existing user ${userId} (${email})`);
    }

    // Check organization or create one
    let orgRes = await client.query('SELECT id, name FROM organizations LIMIT 1');
    let orgId: string;
    if (orgRes.rows.length === 0) {
      orgId = `org_e2e_${crypto.randomUUID().slice(0, 8)}`;
      await client.query(`
        INSERT INTO organizations (id, name, "createdAt", "updatedAt")
        VALUES ($1, 'Bondi Auto Repair Masters', NOW(), NOW())
      `, [orgId]);
      console.log(`Created org ${orgId}`);
    } else {
      orgId = orgRes.rows[0].id;
      console.log(`Using existing org ${orgId} (${orgRes.rows[0].name})`);
    }

    // Check organization member
    let memRes = await client.query('SELECT id FROM organization_members WHERE "userId" = $1 AND "organizationId" = $2', [userId, orgId]);
    if (memRes.rows.length === 0) {
      await client.query(`
        INSERT INTO organization_members (id, "userId", "organizationId", role)
        VALUES ($1, $2, $3, 'owner')
      `, [`mem_e2e_${crypto.randomUUID().slice(0, 8)}`, userId, orgId]);
      console.log(`Linked user ${userId} as owner of ${orgId}`);
    }

    // Ensure subscription plan and active subscription exist
    let planRes = await client.query(`SELECT id FROM subscription_plans WHERE name ILIKE '%team%' LIMIT 1`);
    let planId: string;
    if (planRes.rows.length === 0) {
      planId = `plan_e2e_${crypto.randomUUID().slice(0, 8)}`;
      await client.query(`
        INSERT INTO subscription_plans (id, name, price, interval, "maxMembers", "isActive", "createdAt", "updatedAt")
        VALUES ($1, 'Team Workshop Tier', 150.00, 'month', 10, true, NOW(), NOW())
      `, [planId]);
      console.log(`Created subscription plan ${planId}`);
    } else {
      planId = planRes.rows[0].id;
    }

    // Upsert active subscription for orgId
    const subEnd = new Date(Date.now() + 365 * 24 * 3600 * 1000); // 1 year ahead
    await client.query(`
      INSERT INTO subscriptions (id, "organizationId", "planId", status, "currentPeriodStart", "currentPeriodEnd", "createdAt", "updatedAt")
      VALUES ($1, $2, $3, 'active', NOW(), $4, NOW(), NOW())
      ON CONFLICT ("organizationId") DO UPDATE
      SET status = 'active', "planId" = $3, "currentPeriodEnd" = $4, "updatedAt" = NOW()
    `, [`sub_e2e_${crypto.randomUUID().slice(0, 8)}`, orgId, planId, subEnd]);
    console.log(`Ensured active subscription for org ${orgId}`);

    // Create active session
    const sessionToken = `sess_e2e_${crypto.randomUUID().replace(/-/g, '')}`;
    const expiresAt = new Date(Date.now() + 30 * 24 * 3600 * 1000); // 30 days
    await client.query(`
      INSERT INTO sessions (id, "userId", token, "expiresAt", "createdAt", "updatedAt")
      VALUES ($1, $2, $3, $4, NOW(), NOW())
    `, [`sess_id_${crypto.randomUUID().slice(0, 8)}`, userId, sessionToken, expiresAt]);
    console.log(`Created active session in DB for user ${userId} with token ${sessionToken}`);

    // Compute signed cookie value
    const signedSessionCookie = signCookieValue(sessionToken, authSecret);
    console.log(`Generated signed session cookie`);

    // Create Playwright storageState
    const storageState = {
      cookies: [
        {
          name: 'better-auth.session_token',
          value: signedSessionCookie,
          domain: 'localhost',
          path: '/',
          expires: Math.floor(expiresAt.getTime() / 1000),
          httpOnly: true,
          secure: false,
          sameSite: 'Lax',
        },
        {
          name: 'active-org-id',
          value: orgId,
          domain: 'localhost',
          path: '/',
          expires: Math.floor(expiresAt.getTime() / 1000),
          httpOnly: false,
          secure: false,
          sameSite: 'Lax',
        },
      ],
      origins: [
        {
          origin: 'http://localhost:3000',
          localStorage: [],
        },
      ],
    };

    const authDir = path.resolve(process.cwd(), 'e2e/.auth');
    if (!fs.existsSync(authDir)) {
      fs.mkdirSync(authDir, { recursive: true });
    }
    const storageStatePath = path.join(authDir, 'user.json');
    fs.writeFileSync(storageStatePath, JSON.stringify(storageState, null, 2));
    console.log(`StorageState successfully written to ${storageStatePath}`);

    return { userId, orgId, sessionToken };
  } finally {
    await client.end();
  }
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
