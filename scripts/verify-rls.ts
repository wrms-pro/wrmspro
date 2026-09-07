/**
 * Prove row-level security actually isolates tenants. DESTRUCTIVE.
 *
 *   npm run verify:rls
 *
 * Run against a **disposable** database only. It creates a role, enables RLS on
 * forty tables and writes fixture rows. The CI `database` job builds a fresh
 * Postgres service for each run, which is what this is for; it refuses to run
 * against anything that looks like production.
 *
 * ## Why a script and not a vitest file
 *
 * Every existing multitenancy test mocks Prisma, so what they assert is that
 * the application *passes* `organizationId` into a where clause. That is worth
 * having and it is not the same claim as "the database enforces isolation".
 * This is the second claim, and it cannot be made without a real Postgres and
 * a real non-superuser connection.
 *
 * ## The trap this exists to catch
 *
 * Postgres exempts two kinds of connection from RLS: the table owner, unless
 * the table also has FORCE; and any superuser, which FORCE does not change.
 * The application connects as POSTGRES_USER today, which is both. Applying the
 * policies to that deployment would change nothing at all -- they would exist,
 * show up in `\d+`, and be bypassed by every query. Case 6 below asserts that
 * this is still true, so the day someone believes RLS is protecting production
 * they can be shown otherwise.
 */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Client } from 'pg'

const POLICY_FILE = join(process.cwd(), 'prisma', 'manual', 'row-level-security.sql')

const APP_ROLE = 'rls_verify_app'
const APP_PASSWORD = `verify-${randomUUID()}`
const ORG_A = 'rls-verify-org-a'
const ORG_B = 'rls-verify-org-b'

type Check = { name: string; ok: boolean; detail: string }
const checks: Check[] = []

function record(name: string, ok: boolean, detail: string) {
  checks.push({ name, ok, detail })
}

/** Everything after the stage 2 marker: the policies, without the role setup. */
function policyStatements(): string {
  const sql = readFileSync(POLICY_FILE, 'utf8')
  const marker = sql.indexOf('-- STAGE 2')
  if (marker === -1) throw new Error('STAGE 2 marker not found in the policy file')
  return sql.slice(marker)
}

function assertDisposable(url: string) {
  // Not a security control -- someone determined can still point this at
  // anything. It is here because the failure is silent and total: this script
  // enables RLS on forty tables and creates a login role.
  const looksProduction = /prod|live|amazonaws|rds|neon|supabase/i.test(url)
  if (looksProduction) {
    throw new Error(
      `DATABASE_URL looks like a real deployment (${url.replace(/:[^:@]*@/, ':***@')}). ` +
        'This script is destructive; point it at a disposable database.'
    )
  }
}

async function main() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set')
  assertDisposable(url)

  const admin = new Client({ connectionString: url })
  await admin.connect()

  // --- setup ---------------------------------------------------------------
  await admin.query(`DROP ROLE IF EXISTS ${APP_ROLE}`)
  await admin.query(
    `CREATE ROLE ${APP_ROLE} LOGIN PASSWORD '${APP_PASSWORD}' NOSUPERUSER NOCREATEDB NOCREATEROLE`
  )
  await admin.query(`GRANT USAGE ON SCHEMA public TO ${APP_ROLE}`)
  await admin.query(
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP_ROLE}`
  )
  await admin.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${APP_ROLE}`)

  // Start from nothing, so what is measured is the policy file and not
  // whatever a previous run left behind. The file drops each policy it is
  // about to create, which leaves a policy that has been *removed* from the
  // file still in place: a run against a reused database then reports the
  // removed table as isolated. Found by planting exactly that.
  const { rows: existing } = await admin.query<{ tablename: string; policyname: string }>(
    `SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public'`
  )
  for (const policy of existing) {
    await admin.query(`DROP POLICY IF EXISTS "${policy.policyname}" ON "${policy.tablename}"`)
  }
  const { rows: secured } = await admin.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND rowsecurity`
  )
  for (const table of secured) {
    await admin.query(`ALTER TABLE "${table.tablename}" DISABLE ROW LEVEL SECURITY`)
  }

  await admin.query(policyStatements())

  const { rows: policyCount } = await admin.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM pg_policies WHERE schemaname = 'public'`
  )
  // Vacuity guard: with no policies applied every check below passes trivially,
  // because there is nothing to be isolated from.
  record(
    'policies were applied',
    Number(policyCount[0].n) >= 30,
    `${policyCount[0].n} policies on public schema`
  )

  // Two tenants, each with rows the other must not see.
  const userId = (await admin.query<{ id: string }>('SELECT id FROM users LIMIT 1')).rows[0]?.id
  if (!userId) throw new Error('no users in the database; run the seed first')

  for (const org of [ORG_A, ORG_B]) {
    await admin.query(
      `INSERT INTO organizations (id, name, "createdAt", "updatedAt")
       VALUES ($1, $2, NOW(), NOW()) ON CONFLICT (id) DO NOTHING`,
      [org, `RLS Verify ${org}`]
    )
  }
  await admin.query(`DELETE FROM customers WHERE id LIKE 'rls-verify-%'`)
  await admin.query(
    `INSERT INTO customers (id, name, "userId", "organizationId", "createdAt", "updatedAt")
     VALUES ('rls-verify-a1', 'A One', $1, $2, NOW(), NOW()),
            ('rls-verify-a2', 'A Two', $1, $2, NOW(), NOW()),
            ('rls-verify-b1', 'B One', $1, $3, NOW(), NOW())`,
    [userId, ORG_A, ORG_B]
  )

  // Audit rows of both kinds: one owned by a workshop, one owned by nobody.
  // The second is what the platform arm of the audit_logs policy exists for.
  await admin.query(`DELETE FROM audit_logs WHERE id LIKE 'rls-verify-%'`)
  await admin.query(
    `INSERT INTO audit_logs (id, action, message, "organizationId", "timestamp")
     VALUES ('rls-verify-audit-a', 'invoice.void', 'tenant row', $1, NOW()),
            ('rls-verify-audit-platform', 'auth.loginFailed', 'platform row', NULL, NOW())`,
    [ORG_A]
  )

  // --- as the application role --------------------------------------------
  const appUrl = new URL(url)
  appUrl.username = APP_ROLE
  appUrl.password = APP_PASSWORD
  const app = new Client({ connectionString: appUrl.toString() })
  await app.connect()

  const scopedCount = async (org: string, where: string) => {
    await app.query('BEGIN')
    // SET LOCAL, not SET: scoped to the transaction, so a pooled connection
    // cannot carry one tenant's value into another tenant's query.
    await app.query(`SET LOCAL "app.current_organization" = '${org}'`)
    const { rows } = await app.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM customers WHERE ${where}`
    )
    await app.query('COMMIT')
    return Number(rows[0].n)
  }

  // 1 & 2. Each tenant sees its own rows and only its own.
  const aSeesOwn = await scopedCount(ORG_A, `id LIKE 'rls-verify-%'`)
  record('tenant A sees its own rows', aSeesOwn === 2, `saw ${aSeesOwn}, expected 2`)

  const bSeesOwn = await scopedCount(ORG_B, `id LIKE 'rls-verify-%'`)
  record('tenant B sees its own rows', bSeesOwn === 1, `saw ${bSeesOwn}, expected 1`)

  // 3. The one that matters: neither can see the other.
  const aSeesB = await scopedCount(ORG_A, `"organizationId" = '${ORG_B}'`)
  record("tenant A cannot see tenant B's rows", aSeesB === 0, `saw ${aSeesB}, expected 0`)

  // 4. No organisation set means nothing, not everything.
  const { rows: unscoped } = await app.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM customers`
  )
  record(
    'an unscoped connection sees nothing',
    Number(unscoped[0].n) === 0,
    `saw ${unscoped[0].n}, expected 0`
  )

  // 5. WITH CHECK: a tenant cannot write a row into another tenant.
  await app.query('BEGIN')
  await app.query(`SET LOCAL "app.current_organization" = '${ORG_B}'`)
  let insertRejected = false
  let insertDetail = 'the insert was accepted'
  try {
    await app.query(
      `INSERT INTO customers (id, name, "userId", "organizationId", "createdAt", "updatedAt")
       VALUES ('rls-verify-smuggled', 'Smuggled', $1, $2, NOW(), NOW())`,
      [userId, ORG_A]
    )
  } catch (error) {
    insertRejected = /row-level security/i.test((error as Error).message)
    insertDetail = (error as Error).message.split('\n')[0]
  }
  await app.query('ROLLBACK')
  record('a tenant cannot write into another tenant', insertRejected, insertDetail)

  // 6. An unqualified UPDATE reaches only the current tenant's rows.
  await app.query('BEGIN')
  await app.query(`SET LOCAL "app.current_organization" = '${ORG_B}'`)
  const updated = await app.query(`UPDATE customers SET name = 'rls-verify-touched'`)
  await app.query('ROLLBACK')
  record(
    'an unqualified UPDATE is scoped to the tenant',
    updated.rowCount === 1,
    `updated ${updated.rowCount} rows, expected 1 (tenant B has one)`
  )

  // 7. audit_logs: the platform arm, and the bound on what it can reach.
  //
  // `audit_logs` is the one table whose organizationId is nullable on purpose.
  // Its NULL rows -- a failed login for an unknown email, a super-admin acting
  // on the platform, an account deleting itself -- cannot be written or read
  // under the tenant arm, because `NULL = anything` is NULL. So the policy has
  // a second arm gated on `app.platform_scope`.
  //
  // The four checks below are the whole argument for that arm being safe. The
  // first two say it works; the last two say it is bounded, which is the half
  // that distinguishes it from a super-admin escape.

  const auditCount = async (setup: string, where: string) => {
    await app.query('BEGIN')
    await app.query(setup)
    const { rows } = await app.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM audit_logs WHERE ${where}`
    )
    await app.query('COMMIT')
    return Number(rows[0].n)
  }

  // 7a. Without the platform scope, a tenant-less row cannot even be written.
  //     This is the defect the arm exists to fix: logAudit catches its own
  //     failures, so the symptom would be an audit trail that quietly stopped.
  await app.query('BEGIN')
  let platformInsertRejected = false
  let platformInsertDetail = 'the insert was accepted with no scope declared'
  try {
    await app.query(
      `INSERT INTO audit_logs (id, action, "organizationId", "timestamp")
       VALUES ('rls-verify-audit-unscoped', 'auth.loginFailed', NULL, NOW())`
    )
  } catch (error) {
    platformInsertRejected = /row-level security/i.test((error as Error).message)
    platformInsertDetail = (error as Error).message.split('\n')[0]
  }
  await app.query('ROLLBACK')
  record(
    'a tenant-less audit row is rejected without the platform scope',
    platformInsertRejected,
    platformInsertDetail
  )

  // 7b. With it, the write is accepted.
  await app.query('BEGIN')
  await app.query(`SET LOCAL "app.platform_scope" = 'on'`)
  let platformInsertAccepted = true
  let acceptedDetail = 'accepted'
  try {
    await app.query(
      `INSERT INTO audit_logs (id, action, "organizationId", "timestamp")
       VALUES ('rls-verify-audit-scoped', 'auth.loginFailed', NULL, NOW())`
    )
  } catch (error) {
    platformInsertAccepted = false
    acceptedDetail = (error as Error).message.split('\n')[0]
  }
  await app.query('ROLLBACK')
  record(
    'the platform scope admits a tenant-less audit row',
    platformInsertAccepted,
    acceptedDetail
  )

  // 7c. The bound. The platform scope must not reach a workshop's rows -- if it
  //     did it would be a super-admin escape wearing a narrower name.
  const platformSeesTenant = await auditCount(
    `SET LOCAL "app.platform_scope" = 'on'`,
    `id = 'rls-verify-audit-a'`
  )
  record(
    "the platform scope cannot see a workshop's audit rows",
    platformSeesTenant === 0,
    `saw ${platformSeesTenant}, expected 0`
  )

  const platformSeesOwn = await auditCount(
    `SET LOCAL "app.platform_scope" = 'on'`,
    `id = 'rls-verify-audit-platform'`
  )
  record(
    'the platform scope sees the rows that belong to nobody',
    platformSeesOwn === 1,
    `saw ${platformSeesOwn}, expected 1`
  )

  // 7d. And the reverse: a workshop cannot read the platform's rows, which
  //     carry other people's email addresses and super-admin activity.
  const tenantSeesPlatform = await auditCount(
    `SET LOCAL "app.current_organization" = '${ORG_A}'`,
    `id = 'rls-verify-audit-platform'`
  )
  record(
    "a workshop cannot see the platform's audit rows",
    tenantSeesPlatform === 0,
    `saw ${tenantSeesPlatform}, expected 0`
  )

  await app.end()

  // 8. The application's own primitive, not a hand-written copy of it.
  //
  // Everything above proves the policies work when the right SQL is sent. This
  // proves `withTenant` sends it -- through Prisma, through the driver adapter,
  // as the unprivileged role. A check that only ever exercises psql would pass
  // just as happily while the code path the product uses was broken.
  //
  // The client reads DATABASE_URL when its module is first imported, so the
  // import has to come after the variable is changed.
  const realUrl = process.env.DATABASE_URL
  process.env.DATABASE_URL = appUrl.toString()
  try {
    const { withTenant, currentTenant } = await import('../src/lib/tenant-db')

    const seenByPrisma = await withTenant(ORG_A, async (tx) => {
      const tenant = await currentTenant(tx)
      const own = await tx.customer.count({ where: { id: { startsWith: 'rls-verify-' } } })
      const other = await tx.customer.count({ where: { organizationId: ORG_B } })
      return { tenant, own, other }
    })

    record(
      'withTenant declares the organisation to Postgres',
      seenByPrisma.tenant === ORG_A,
      `Postgres reported '${seenByPrisma.tenant}', expected '${ORG_A}'`
    )
    record(
      'withTenant sees only its own tenant through Prisma',
      seenByPrisma.own === 2 && seenByPrisma.other === 0,
      `own ${seenByPrisma.own} (expected 2), other ${seenByPrisma.other} (expected 0)`
    )

    // The setting must not survive the transaction that set it. If it does, a
    // pooled connection carries one tenant's value into the next request.
    const { db: appDb } = await import('../src/lib/db')
    const leaked = await appDb.$queryRaw<Array<{ tenant: string }>>`
      SELECT current_setting('app.current_organization', true) AS tenant`
    record(
      'the tenant does not outlive its transaction',
      !leaked[0]?.tenant,
      `after the transaction the connection reported '${leaked[0]?.tenant ?? ''}', expected empty`
    )
    await appDb.$disconnect()
  } finally {
    process.env.DATABASE_URL = realUrl
  }

  // 9. The superuser bypass, asserted rather than assumed.
  const { rows: asSuper } = await admin.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM customers WHERE id LIKE 'rls-verify-%'`
  )
  record(
    'a superuser connection still bypasses every policy',
    Number(asSuper[0].n) === 3,
    `saw ${asSuper[0].n} of 3 -- this is why the application must not connect as one`
  )

  // 10. A constraint violation aborts the rest of its transaction.
  //
  // Not an RLS property, but the premise the whole withTenant conversion rests
  // on. Once every action runs inside a transaction, any action that catches a
  // unique violation to produce a friendlier message -- clockIn asks "which
  // job are they already on?" -- must ask in a NEW transaction. Inside the
  // failed one Postgres refuses every further statement, and the helpful
  // message is replaced by a raw infrastructure error.
  //
  // Asserted here because it cannot be asserted anywhere else: a mocked Prisma
  // client answers the follow-up query happily, so the unit tests pass either
  // way and would not notice the difference.
  await admin.query('BEGIN')
  try {
    await admin.query(
      `INSERT INTO customers (id, name, "userId", "organizationId", "createdAt", "updatedAt")
       VALUES ('rls-verify-a1', 'Duplicate', $1, $2, NOW(), NOW())`,
      [userId, ORG_A]
    )
  } catch {
    // Expected: rls-verify-a1 already exists. The point is what happens next.
  }
  let followUpCode = ''
  try {
    await admin.query('SELECT 1')
  } catch (error) {
    followUpCode = (error as { code?: string }).code ?? 'unknown'
  }
  await admin.query('ROLLBACK')
  record(
    'a constraint violation aborts the rest of its transaction',
    followUpCode === '25P02',
    followUpCode === '25P02'
      ? 'a follow-up query raised 25P02 in_failed_sql_transaction, so a catch block must open a new transaction to ask its question'
      : `expected SQLSTATE 25P02, saw ${followUpCode || 'no error at all -- the follow-up succeeded'}`
  )

  // A fresh transaction on the same connection is unaffected, which is what
  // makes the second withTenant in a catch block work.
  const { rows: afterRollback } = await admin.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM customers WHERE id = 'rls-verify-a1'`
  )
  record(
    'a new transaction on the same connection recovers',
    afterRollback[0].n === '1',
    `saw ${afterRollback[0].n} row(s); the duplicate rolled back and the original survived`
  )

  // --- teardown ------------------------------------------------------------
  await admin.query(`DELETE FROM customers WHERE id LIKE 'rls-verify-%'`)
  await admin.query(`DELETE FROM audit_logs WHERE id LIKE 'rls-verify-%'`)
  await admin.query(`DELETE FROM organizations WHERE id IN ($1, $2)`, [ORG_A, ORG_B])
  await admin.query(`DROP OWNED BY ${APP_ROLE}`)
  await admin.query(`DROP ROLE IF EXISTS ${APP_ROLE}`)
  await admin.end()

  // --- report --------------------------------------------------------------
  console.log('\nRow-level security verification')
  console.log('===============================\n')
  for (const check of checks) {
    console.log(`  ${check.ok ? 'PASS' : 'FAIL'}  ${check.name}`)
    console.log(`        ${check.detail}`)
  }
  const failed = checks.filter((c) => !c.ok)
  console.log(`\n  ${checks.length - failed.length}/${checks.length} passed`)
  if (failed.length > 0) {
    console.log('\n  RESULT: tenant isolation is NOT enforced by the database.')
    process.exit(1)
  }
  console.log('\n  RESULT: the database enforces tenant isolation.')
}

main().catch((error) => {
  console.error('\nverify:rls failed to run:', (error as Error).message)
  process.exit(1)
})
