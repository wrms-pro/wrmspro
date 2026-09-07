/**
 * Generate the row-level security policies, from the schema.
 *
 *   npm run rls:policies            # print the SQL
 *   npm run rls:policies -- --check # verify the checked-in file is current
 *
 * Read the header of the generated file before doing anything with it. The
 * short version: enabling RLS is the easy part, and on this deployment it would
 * currently protect nothing, because the application connects as the database
 * owner and a superuser. Both bypass row-level security -- the owner unless
 * FORCE is set, the superuser even then.
 *
 * That is the finding, and it is worth more than the policies: adding policies
 * without changing the connection role produces a database that looks protected
 * in `\d+` and enforces nothing.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const SCHEMA = join(process.cwd(), 'prisma', 'schema.prisma')

/** The Postgres setting each policy compares against. */
const SETTING = 'app.current_organization'

/**
 * The setting that admits rows belonging to no organisation.
 *
 * See PLATFORM_SCOPED below. Deliberately a different name from `SETTING`, and
 * deliberately not a boolean-ish value that a stray empty string could satisfy.
 */
const PLATFORM_SETTING = 'app.platform_scope'

/**
 * Tables carrying organizationId that are deliberately left without a policy.
 *
 * `organization_members` is how a session establishes which organisations it
 * may act for. A policy on it that depends on the current organisation is
 * circular: you cannot read your own membership to discover the org you would
 * need to have set in order to read it.
 */
const EXCLUDED: Record<string, string> = {
  organization_members:
    'circular -- membership is what establishes the current organisation, so a ' +
    'policy keyed on that setting would make it unreadable',

  // The same circularity, arrived at from the two token-authenticated
  // directions. Both rows are read in order to LEARN which organisation the
  // caller is acting in, so there is no setting to compare against yet.
  team_invitations:
    'circular -- accepting an invitation is how someone joins an organisation, ' +
    'so the row is read before any membership or setting exists. The token is ' +
    '32 bytes and single-use, and every other query on this table filters by ' +
    'organizationId, which check:tenancy enforces',
  customer_sessions:
    'circular -- the portal session row is what says which organisation the ' +
    'cookie belongs to, so it is read before the setting can be made. Its ' +
    'token is the credential; every other query on this table filters by ' +
    'organizationId',
}

/**
 * Tables where a NULL organizationId is meaningful, not legacy.
 *
 * ## The problem this solves
 *
 * The plain policy compares `organizationId` to a setting. `NULL = anything`
 * is NULL, which is not true, so a row with no organisation is invisible to
 * every tenant — and, because the same expression is the `WITH CHECK`,
 * *uninsertable* by anyone at all. For eight of the nine originally-nullable
 * columns that is fine, because the answer there was to backfill and make the
 * column NOT NULL: those rows had an organisation, the schema had just lost
 * track of it.
 *
 * `audit_logs` is the one where it is not fine. Some of its rows genuinely
 * have no organisation, by design:
 *
 *   - a failed login for an email address that matches no user;
 *   - a super-admin acting on the platform rather than in a workshop
 *     (`with-super-admin.ts` passes `organizationId: ""` on purpose);
 *   - `account.delete`, written after the user and their memberships are gone,
 *     which is exactly when you want the record.
 *
 * Under the plain policy every one of those inserts is rejected, and
 * `logAudit` catches and logs the rejection rather than failing the action —
 * so the audit trail would quietly lose precisely the entries an incident
 * investigation starts from. That is a worse outcome than the isolation risk
 * it would be buying.
 *
 * ## The decision
 *
 * A second arm on the policy, gated on its own setting, admitting *only* rows
 * where `organizationId IS NULL`.
 *
 * The alternative on the table was a super-admin escape: a role or a flag that
 * lifts the policy. This is strictly narrower and that is the whole argument
 * for it — `app.platform_scope` cannot expose one workshop's rows to another,
 * because the arm it enables matches nothing that belongs to a workshop. A
 * bug that sets it in the wrong place leaks the platform's own rows to a
 * tenant, which is bad; a bug that sets a super-admin flag in the wrong place
 * leaks every tenant to every tenant, which is the breach this entire effort
 * exists to make impossible.
 *
 * A table listed here is asserting that its NULL rows are intentional. Every
 * other nullable organizationId is a backfill that has not happened yet, and
 * `main()` refuses to generate until each one is either backfilled or listed.
 */
const PLATFORM_SCOPED: Record<string, string> = {
  audit_logs:
    'failed logins for unknown emails, super-admin platform actions, and ' +
    'account deletion after the memberships are gone -- all genuinely ' +
    'tenant-less, and all rejected outright by the plain policy',
}

type Table = { model: string; table: string; nullable: boolean }

function report(line = ''): void {
  // biome-ignore lint/suspicious/noConsole: this script's output is its product
  console.warn(line)
}

function emit(text: string): void {
  process.stdout.write(text)
}

/** Greedy wrap, so a long reason does not become one 200-column comment. */
function wrap(text: string, prefix: string, width = 76): string[] {
  const lines: string[] = []
  let line = prefix
  for (const word of text.split(/\s+/)) {
    if (line.length > prefix.length && line.length + 1 + word.length > width) {
      lines.push(line)
      line = prefix
    }
    line += line.length > prefix.length ? ` ${word}` : word
  }
  if (line.length > prefix.length) lines.push(line)
  return lines
}

function tenantTables(): Table[] {
  const schema = readFileSync(SCHEMA, 'utf8')
  const found: Table[] = []
  for (const [, model, body] of schema.matchAll(/^model (\w+) \{(.*?)^\}/gms)) {
    const match = body.match(/^\s*organizationId\s+String(\??)/m)
    if (!match) continue
    found.push({
      model,
      table: body.match(/@@map\("([^"]+)"\)/)?.[1] ?? model,
      nullable: match[1] === '?',
    })
  }
  return found.sort((a, b) => a.table.localeCompare(b.table))
}

function sql(tables: Table[]): string {
  const covered = tables.filter((t) => !(t.table in EXCLUDED))
  const nullable = tables.filter((t) => t.nullable).map((t) => t.table)

  const out: string[] = [
    '-- Row-level security for tenant-owned tables.',
    '--',
    '-- GENERATED by scripts/generate-rls-policies.ts. Regenerate rather than',
    '-- hand-editing, so the policy list cannot drift from the schema.',
    '--',
    '-- ==========================================================================',
    '-- READ THIS FIRST. Applying this file alone protects nothing.',
    '-- ==========================================================================',
    '--',
    '-- Postgres exempts two kinds of connection from row-level security:',
    '--',
    '--   * the table owner, unless the table also has FORCE ROW LEVEL SECURITY;',
    '--   * any superuser, and FORCE does not change that.',
    '--',
    '-- The application currently connects as `wrms`, which is POSTGRES_USER',
    '-- in docker-compose. That role owns every table Prisma created and is a',
    '-- superuser. So on today\'s deployment these policies would exist, show up',
    '-- in \\d+, and be bypassed by every query the application makes.',
    '--',
    '-- That is the trap this file exists to avoid walking into. RLS here is not',
    '-- "run some SQL"; it is a change of connection role, and the SQL is the',
    '-- smaller half.',
    '--',
    '-- WHAT HAS TO BE TRUE FIRST',
    '--',
    '--   1. The nine nullable organizationId columns are NOT NULL. A policy',
    '--      comparing organizationId to a setting cannot evaluate against NULL,',
    '--      so those rows would become invisible rather than protected.',
    `--      See prisma/manual/backfill-organization-id.sql. (${nullable.length} left,`,
    `--      ${nullable.filter((t) => t in PLATFORM_SCOPED).length} of them nullable on purpose -- see below.)`,
    '--   2. A dedicated application role exists that is neither superuser nor',
    '--      table owner, and DATABASE_URL points at it. Stage 1 below creates',
    '--      one; the password must not be the literal below.',
    '--   3. Every request sets the organisation for its transaction:',
    '--',
    `--        SET LOCAL "${SETTING}" = '<organizationId>';`,
    '--',
    '--      SET LOCAL, not SET: it is scoped to the transaction, so a pooled',
    '--      connection cannot carry one tenant\'s value into another tenant\'s',
    '--      query. That means every read has to run inside a transaction, which',
    '--      is an application change Prisma does not make for you, and it is the',
    '--      substantial piece of work here. Untested -- see ADR-001.',
    '--   4. The queries that cannot declare a tenant have had their migrations',
    '--      run. `npm run check:tenant-conversion` prints the list and what each',
    '--      one needs; it should say "0 break" before the switch. Today it does',
    '--      not, and the two that break do so silently -- inbound SMS on webhook',
    '--      URLs issued before they carried `org`, and Stripe subscriptions',
    '--      created before checkout wrote organizationId into their metadata.',
    '--',
    '-- Until 2 and 3 are done, applying this file makes the application return',
    '-- nothing at all (once the role changes) or silently nothing-at-all-changes',
    '-- (while it stays superuser). Neither is a good surprise.',
    '--',
    `-- ${covered.length} tables get a policy; ${Object.keys(EXCLUDED).length} carry organizationId and are excluded:`,
    ...Object.entries(EXCLUDED).map(([t, why]) => `--   ${t}: ${why}`),
    '',
    '-- ==========================================================================',
    '-- STAGE 1 -- the application role. Run once, as a superuser.',
    '-- ==========================================================================',
    '',
    '-- CHANGE THIS PASSWORD.',
    "CREATE ROLE wrms_app LOGIN PASSWORD 'change-me' NOSUPERUSER NOCREATEDB NOCREATEROLE;",
    'GRANT USAGE ON SCHEMA public TO wrms_app;',
    'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wrms_app;',
    'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO wrms_app;',
    '-- So future Prisma migrations do not silently create tables this role',
    '-- cannot touch.',
    'ALTER DEFAULT PRIVILEGES IN SCHEMA public',
    '    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wrms_app;',
    'ALTER DEFAULT PRIVILEGES IN SCHEMA public',
    '    GRANT USAGE, SELECT ON SEQUENCES TO wrms_app;',
    '',
    '-- ==========================================================================',
    '-- STAGE 2 -- policies.',
    '-- ==========================================================================',
    '--',
    '-- FORCE as well as ENABLE, so the owner is subject to them too. A migration',
    '-- run as the owner will then also be filtered, which is why migrations',
    '-- should run as a superuser and the application should not.',
    '',
  ]

  for (const { table } of covered) {
    const platform = table in PLATFORM_SCOPED
    // Both arms, or just the tenant one. Built once and used for USING and
    // WITH CHECK alike: a policy whose read arm and write arm disagree is a
    // policy that lets a row be written and then never read back.
    const predicate = platform
      ? [
          `("organizationId" = current_setting('${SETTING}', true)`,
          `     OR ("organizationId" IS NULL`,
          `         AND current_setting('${PLATFORM_SETTING}', true) = 'on'))`,
        ]
      : [`("organizationId" = current_setting('${SETTING}', true))`]

    out.push(`-- ${table}`)
    if (platform) {
      out.push(`-- Also admits rows with no organisation, under ${PLATFORM_SETTING}:`)
      out.push(...wrap(`${PLATFORM_SCOPED[table]}.`, '--   '))
      out.push('-- That arm can only ever match organizationId IS NULL, so it cannot')
      out.push("-- expose one workshop's rows to another.")
    }
    out.push(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`)
    out.push(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY;`)
    out.push(`DROP POLICY IF EXISTS "${table}_tenant_isolation" ON "${table}";`)
    out.push(`CREATE POLICY "${table}_tenant_isolation" ON "${table}"`)
    out.push(`    USING ${predicate[0]}`)
    for (const line of predicate.slice(1)) out.push(`    ${line}`)
    out.push(`    WITH CHECK ${predicate[0]}`)
    for (const line of predicate.slice(1)) out.push(`    ${line}`)
    out[out.length - 1] += ';'
    out.push('')
  }

  out.push('-- `current_setting(..., true)` returns NULL when the setting is absent, and')
  out.push('-- `column = NULL` is NULL, which is not true -- so a connection that forgot')
  out.push('-- to set the organisation sees no rows rather than every row. Failing')
  out.push('-- closed is the whole point.')
  out.push('')
  return out.join('\n')
}

function main(): void {
  const tables = tenantTables()
  const stale = Object.keys(EXCLUDED).filter((t) => !tables.some((x) => x.table === t))
  if (stale.length > 0) {
    report(`EXCLUDED names tables that no longer carry organizationId: ${stale.join(', ')}`)
    process.exit(1)
  }

  const stalePlatform = Object.keys(PLATFORM_SCOPED).filter(
    (t) => !tables.some((x) => x.table === t && x.nullable)
  )
  if (stalePlatform.length > 0) {
    report(
      `PLATFORM_SCOPED names tables whose organizationId is not nullable: ${stalePlatform.join(', ')}. ` +
        'A NOT NULL column can never produce a row for that policy arm to match, so the arm is ' +
        'dead weight granting an exception nobody needs. Remove the entry.'
    )
    process.exit(1)
  }

  // The one that actually matters. A nullable organizationId that nobody has
  // decided about produces a policy which silently rejects every insert of a
  // tenant-less row -- and `logAudit` swallows that rejection, so the symptom
  // is a table that stops growing rather than anything failing.
  const undecided = tables
    .filter((t) => t.nullable && !(t.table in PLATFORM_SCOPED) && !(t.table in EXCLUDED))
    .map((t) => t.table)
  if (undecided.length > 0) {
    report(`Nullable organizationId with no decision recorded: ${undecided.join(', ')}`)
    report('  Either backfill the column and make it NOT NULL (the usual answer), or add it to')
    report('  PLATFORM_SCOPED with the reason its NULL rows are intentional.')
    process.exit(1)
  }

  if (process.argv.includes('--check')) {
    const generated = sql(tables)
    const path = join(process.cwd(), 'prisma', 'manual', 'row-level-security.sql')
    let committed = ''
    try {
      committed = readFileSync(path, 'utf8')
    } catch {
      report(`${path} is missing. Run: npm run rls:policies > prisma/manual/row-level-security.sql`)
      process.exit(1)
    }
    if (committed.replace(/\r/g, '') !== generated.replace(/\r/g, '')) {
      report('prisma/manual/row-level-security.sql is out of date with the schema.')
      report('Regenerate: npm run rls:policies > prisma/manual/row-level-security.sql')
      process.exit(1)
    }
    report(`row-level-security.sql is current: ${tables.length} tenant tables.`)
    return
  }

  emit(sql(tables))
}

main()
