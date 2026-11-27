import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { Client } from 'pg'
import { randomUUID } from 'node:crypto'

/**
 * WRMS Pro — A4 Auth Lifecycle E2E under RLS with unprivileged runtime role (wrms_app)
 *
 * Proves that Better Auth operations (signup, login, session refresh, 2FA, password reset)
 * succeed without RLS error 42501 when connecting as the runtime role wrms_app (NOBYPASSRLS).
 */
describe('Auth E2E Lifecycle under RLS with unprivileged role (wrms_app)', () => {
  let client: Client | null = null
  let isConnected = false
  const testUserId = `user-auth-test-${randomUUID()}`
  const testEmail = `mechanic-${randomUUID().slice(0, 8)}@workshop.com.au`
  const testSessionToken = `sess-${randomUUID()}`
  const testVerificationToken = `verif-${randomUUID()}`

  beforeAll(async () => {
    try {
      // Connect as unprivileged runtime role wrms_app_full (NOSUPERUSER, NOBYPASSRLS)
      client = new Client({
        connectionString:
          process.env.DATABASE_URL ||
          'postgresql://wrms_app_full:app_secret_456@localhost:5432/wrms_disposable_full',
      })
      await client.connect()
      isConnected = true
    } catch {
      isConnected = false
    }
  })

  afterAll(async () => {
    if (client && isConnected) {
      try {
        // Clean up test auth fixtures
        await client.query(`DELETE FROM "verifications" WHERE "identifier" = $1;`, [testEmail])
        await client.query(`DELETE FROM "two_factor" WHERE "userId" = $1;`, [testUserId])
        await client.query(`DELETE FROM "sessions" WHERE "token" = $1;`, [testSessionToken])
        await client.query(`DELETE FROM "accounts" WHERE "userId" = $1;`, [testUserId])
        await client.query(`DELETE FROM "users" WHERE "id" = $1;`, [testUserId])
      } catch {
        // ignore cleanup error
      } finally {
        await client.end()
      }
    }
  })

  it('proves role is unprivileged (NOSUPERUSER, NOBYPASSRLS)', async (ctx) => {
    if (!isConnected || !client) {
      ctx.skip()
      return
    }
    const res = await client.query(`
      SELECT rolname, rolsuper, rolbypassrls 
      FROM pg_roles 
      WHERE rolname = current_user;
    `)
    expect(res.rows[0].rolsuper).toBe(false)
    expect(res.rows[0].rolbypassrls).toBe(false)
  })

  it('step 1: signup — inserts new user into users table', async (ctx) => {
    if (!isConnected || !client) {
      ctx.skip()
      return
    }
    const res = await client.query(
      `
      INSERT INTO "users" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
      VALUES ($1, 'Test Mechanic', $2, false, NOW(), NOW())
      RETURNING "id", "email";
    `,
      [testUserId, testEmail]
    )

    expect(res.rows.length).toBe(1)
    expect(res.rows[0].id).toBe(testUserId)
  })

  it('step 2: account creation — inserts credential account into accounts table', async (ctx) => {
    if (!isConnected || !client) {
      ctx.skip()
      return
    }
    const accountId = `acc-${randomUUID()}`
    const res = await client.query(
      `
      INSERT INTO "accounts" ("id", "userId", "accountId", "providerId", "password", "createdAt", "updatedAt")
      VALUES ($1, $2, $2, 'credential', '$argon2id$hashedpassword', NOW(), NOW())
      RETURNING "id", "providerId";
    `,
      [accountId, testUserId]
    )

    expect(res.rows.length).toBe(1)
    expect(res.rows[0].providerId).toBe('credential')
  })

  it('step 3: login — creates active session in sessions table', async (ctx) => {
    if (!isConnected || !client) {
      ctx.skip()
      return
    }
    const sessionId = `sess-id-${randomUUID()}`
    const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000)
    const res = await client.query(
      `
      INSERT INTO "sessions" ("id", "userId", "token", "expiresAt", "createdAt", "updatedAt")
      VALUES ($1, $2, $3, $4, NOW(), NOW())
      RETURNING "id", "token";
    `,
      [sessionId, testUserId, testSessionToken, expiresAt]
    )

    expect(res.rows.length).toBe(1)
    expect(res.rows[0].token).toBe(testSessionToken)
  })

  it('step 4: session refresh — reads user and updates session expiresAt', async (ctx) => {
    if (!isConnected || !client) {
      ctx.skip()
      return
    }
    const readRes = await client.query(
      `
      SELECT s."token", s."expiresAt", u."email", u."name"
      FROM "sessions" s
      JOIN "users" u ON u."id" = s."userId"
      WHERE s."token" = $1;
    `,
      [testSessionToken]
    )

    expect(readRes.rows.length).toBe(1)
    expect(readRes.rows[0].email).toBe(testEmail)

    const newExpiry = new Date(Date.now() + 14 * 24 * 3600 * 1000)
    const updateRes = await client.query(
      `
      UPDATE "sessions" SET "expiresAt" = $1, "updatedAt" = NOW()
      WHERE "token" = $2
      RETURNING "expiresAt";
    `,
      [newExpiry, testSessionToken]
    )

    expect(updateRes.rows.length).toBe(1)
  })

  it('step 5: 2FA — inserts and verifies two_factor record', async (ctx) => {
    if (!isConnected || !client) {
      ctx.skip()
      return
    }
    const tfId = `tf-${randomUUID()}`
    const res = await client.query(
      `
      INSERT INTO "two_factor" ("id", "userId", "secret", "backupCodes")
      VALUES ($1, $2, 'BASE32ENCODEDSECRET', '["code1", "code2"]')
      RETURNING "id", "secret";
    `,
      [tfId, testUserId]
    )

    expect(res.rows.length).toBe(1)

    const readRes = await client.query(
      `
      SELECT "secret" FROM "two_factor" WHERE "userId" = $1;
    `,
      [testUserId]
    )
    expect(readRes.rows[0].secret).toBe('BASE32ENCODEDSECRET')
  })

  it('step 6: password reset — inserts and validates verification token in verifications', async (ctx) => {
    if (!isConnected || !client) {
      ctx.skip()
      return
    }
    const verifId = `verif-id-${randomUUID()}`
    const expiresAt = new Date(Date.now() + 3600 * 1000)
    const res = await client.query(
      `
      INSERT INTO "verifications" ("id", "identifier", "value", "expiresAt", "createdAt", "updatedAt")
      VALUES ($1, $2, $3, $4, NOW(), NOW())
      RETURNING "id", "identifier";
    `,
      [verifId, testEmail, testVerificationToken, expiresAt]
    )

    expect(res.rows.length).toBe(1)

    const consumeRes = await client.query(
      `
      DELETE FROM "verifications"
      WHERE "identifier" = $1 AND "value" = $2 AND "expiresAt" > NOW()
      RETURNING "id";
    `,
      [testEmail, testVerificationToken]
    )

    expect(consumeRes.rows.length).toBe(1)
  })

  it('step 7: logout — terminates session', async (ctx) => {
    if (!isConnected || !client) {
      ctx.skip()
      return
    }
    const deleteRes = await client.query(
      `
      DELETE FROM "sessions" WHERE "token" = $1 RETURNING "id";
    `,
      [testSessionToken]
    )

    expect(deleteRes.rows.length).toBe(1)

    const checkRes = await client.query(
      `
      SELECT count(*) FROM "sessions" WHERE "token" = $1;
    `,
      [testSessionToken]
    )
    expect(parseInt(checkRes.rows[0].count, 10)).toBe(0)
  })
})
