/**
 * The conversion ratchet.
 *
 * Every query against a table the row-level policies cover has to run inside a
 * `withTenant` transaction, because that is the only thing that sets
 * `app.current_organization`. A query on the module client is one the policies
 * will match nothing for — silently, with an empty result rather than an error.
 *
 * `check:tenancy` asks whether a query carries an `organizationId` filter.
 * `check:tenant-escape` asks whether a block reaches for the module client
 * after opening a transaction. Neither notices a query that simply never went
 * near a transaction, which is what new code writes by default: the module
 * client is the obvious import and the query looks completely normal.
 *
 * So this holds the line. The remainder below is not a to-do list — every entry
 * is somewhere the tenant is genuinely unknowable, or is waiting on a decision
 * recorded in ADR-014. The build fails on a file that is not listed, or on a
 * listed file that has grown. It does not fail when one shrinks; it says so,
 * and the number here should come down with it.
 *
 * Run:  npm run check:tenant-conversion
 *       npm run check:tenant-conversion -- --list   (print the remainder)
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const ROOT = process.cwd()
const SRC = join(ROOT, 'src')
const LIST_MODE = process.argv.includes('--list')

/**
 * What is still on the module client, and why.
 *
 * `sites` is the count as of the last time someone looked. Reasons are not
 * decoration: an entry with no reason anybody can restate is an entry that
 * should have been converted.
 */
const REMAINING: { file: string; sites: number; reason: string }[] = [
  {
    file: 'features/vehicles/Actions/serviceActions.ts',
    sites: 30,
    reason:
      'Held back deliberately: the Invoice model is being split out of ServiceRecord, and ' +
      'converting 30 sites in a file about to be halved would collide with that work.',
  },

  // ── audit_logs: an open decision ──────────────────────────────────────────
  //
  // The audit log is read across organisations by platform staff investigating
  // an incident, and written from paths that have no organisation at all. Under
  // RLS it needs either a super-admin escape or to stay outside the policies.
  {
    file: 'features/audit/Actions/auditActions.ts',
    sites: 6,
    reason: 'audit_logs: super-admin cross-tenant reads. Needs the escape-or-exempt decision.',
  },
  {
    file: 'lib/audit.ts',
    sites: 1,
    reason: 'audit_logs: writes from paths with no organisation. Same decision.',
  },

  // ── ADR-014 class 3: platform sweeps ──────────────────────────────────────
  //
  // A cron tick asks "which rows anywhere are due?" and one
  // `app.current_organization` cannot answer that. Options A and B are in the
  // ADR; the choice is a product and operations judgement, not a code one.
  { file: 'lib/cron/check-subscriptions.ts', sites: 5, reason: 'ADR-014 class 3: platform sweep.' },
  {
    file: 'lib/cron/low-stock-alerts.ts',
    sites: 5,
    reason:
      'ADR-014 class 3: platform sweep. Five, not four -- one is a raw SELECT over ' +
      'inventory_parts that the accessor scan could not see until this check learned to ' +
      'read table names out of SQL.',
  },
  { file: 'lib/cron/scheduled-messages.ts', sites: 4, reason: 'ADR-014 class 3: platform sweep.' },
  { file: 'lib/cron/report-schedules.ts', sites: 3, reason: 'ADR-014 class 3: platform sweep.' },
  { file: 'lib/cron/reminder-alerts.ts', sites: 2, reason: 'ADR-014 class 3: platform sweep.' },
  { file: 'lib/cron/check-licenses.ts', sites: 1, reason: 'ADR-014 class 3: platform sweep.' },
  { file: 'lib/cron/cleanup-audit-logs.ts', sites: 1, reason: 'ADR-014 class 3: retention sweep.' },
  {
    file: 'lib/cron/cleanup-portal-sessions.ts',
    sites: 1,
    reason: 'ADR-014 class 3: retention sweep.',
  },
  { file: 'lib/cron/demo-reset.ts', sites: 1, reason: 'ADR-014 class 3: platform maintenance.' },
  {
    file: 'features/status-reports/Actions/cleanupExpiredReports.ts',
    sites: 2,
    reason: 'ADR-014 class 3: retention sweep, expiry across every organisation.',
  },
  {
    file: 'features/webhooks/Lib/deliver.ts',
    sites: 4,
    reason: 'ADR-014 class 3: the delivery worker leases due rows across every organisation.',
  },
  {
    file: 'app/api/webhooks/subscription/route.ts',
    sites: 4,
    reason:
      'Subscriptions created before checkout set organizationId metadata have only Stripe\'s own ' +
      'id to match on, and no organisation to declare. Documented at the call site.',
  },

  // ── ADR-014 class 2: provider webhooks ────────────────────────────────────
  //
  // The remaining site in each is the lookup that discovers which workshop the
  // request belongs to. It cannot be scoped by the thing it is finding.
  {
    file: 'app/api/webhooks/sms/twilio/route.ts',
    sites: 1,
    reason: 'ADR-014 class 2: the webhook secret identifies the tenant.',
  },
  {
    file: 'app/api/webhooks/sms/telnyx/route.ts',
    sites: 1,
    reason: 'ADR-014 class 2: the webhook secret identifies the tenant.',
  },
  {
    file: 'app/api/webhooks/sms/vonage/route.ts',
    sites: 1,
    reason: 'ADR-014 class 2: the webhook secret identifies the tenant.',
  },
  {
    file: 'app/api/webhooks/vipps/route.ts',
    sites: 1,
    reason: 'ADR-014 class 2: a callback with no metadata finds its org through a record id.',
  },

  // ── ADR-014 class 4: one user, several organisations ──────────────────────
  {
    file: 'lib/features.ts',
    sites: 1,
    reason: 'ADR-014 class 4: the best plan across every organisation the user owns.',
  },
  {
    file: 'features/dashboard/Actions/dashboardLayoutActions.ts',
    sites: 1,
    reason: 'ADR-014 class 4: the custom cards a user owns across every organisation.',
  },

  // ── No tenant to declare ──────────────────────────────────────────────────
  {
    file: 'app/(public)/auth/layout.tsx',
    sites: 1,
    reason: 'Sign-in page: nobody has signed in, so there is no organisation. Allowlisted.',
  },
  {
    file: 'app/api/public/logo/route.ts',
    sites: 1,
    reason: 'Serves whichever workshop\'s logo it finds first. Allowlisted, and a known wart.',
  },
  {
    file: 'features/admin/Actions/getAdminStats.ts',
    sites: 2,
    reason: 'Platform-wide totals for the admin panel. Cross-tenant on purpose.',
  },
]

/** Table names the policies cover, as they appear in SQL. */
function policiedTables(): Set<string> {
  const policies = readFileSync(join(ROOT, 'prisma/manual/row-level-security.sql'), 'utf8')
  return new Set(
    [...policies.matchAll(/ALTER TABLE "(\w+)" ENABLE ROW LEVEL SECURITY/g)].map((m) => m[1])
  )
}

/** The Prisma accessors for those tables. */
function policiedAccessors(): Set<string> {
  const covered = policiedTables()

  const schema = readFileSync(join(ROOT, 'prisma/schema.prisma'), 'utf8')
  const accessors = new Set<string>()
  for (const m of schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
    const [, model, body] = m
    const mapped = /@@map\("([^"]+)"\)/.exec(body)
    const table = mapped ? mapped[1] : model
    if (covered.has(table)) accessors.add(model[0].toLowerCase() + model.slice(1))
  }
  return accessors
}

function walk(dir: string): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (entry === 'node_modules' || entry === '.next' || entry === '__tests__') continue
      results.push(...walk(full))
    } else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
      results.push(full)
    }
  }
  return results
}

const accessors = policiedAccessors()
const tables = policiedTables()
if (accessors.size === 0) {
  console.error('No policied models resolved — this check is not looking at anything.')
  process.exit(1)
}

const CALL = /\b(db|tx)\s*\.\s*([a-z]\w*)\s*\.\s*\w+\s*\(/g

/**
 * Raw SQL, which the accessor scan cannot see.
 *
 * `db.$queryRaw` against `service_records` is exactly as unscoped as
 * `db.serviceRecord.findMany`, and it was invisible to this gate until the
 * billing history and the message inbox turned out to be reading policied
 * tables that way — two pages that would have gone blank the day the policies
 * came on, with nothing failing anywhere to say why.
 *
 * The table is read out of the SQL rather than assumed, so this fires only on
 * a statement that actually names one the policies cover. `rate_limit_counters`,
 * `job_leases` and a bare `SELECT 1` name none, and are not counted — which is
 * right, not a gap.
 */
const RAW = /\b(db|tx)\s*\.\s*\$(?:query|execute)Raw(?:Unsafe)?\b/g

/**
 * Quoted or bare. Postgres accepts `FROM service_records sr` as readily as
 * `FROM "service_records"`, and this repository writes both — the billing
 * history is entirely unquoted, so matching only the quoted form found the
 * message inbox and walked straight past three queries that read every
 * service record, payment, vehicle and customer in the workshop.
 */
const TABLE_IN_SQL = /\b(?:FROM|JOIN|INTO|UPDATE)\s+"?(\w+)"?/g

/** How far past `$queryRaw` to read looking for a table name. */
const SQL_WINDOW = 4000

let converted = 0
const onModuleClient = new Map<string, number>()

for (const file of walk(SRC)) {
  const src = readFileSync(file, 'utf8')
  const rel = relative(SRC, file).split(sep).join('/')
  CALL.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = CALL.exec(src)) !== null) {
    const [, client, accessor] = m
    if (!accessors.has(accessor)) continue
    if (client === 'tx') converted++
    else onModuleClient.set(rel, (onModuleClient.get(rel) ?? 0) + 1)
  }

  RAW.lastIndex = 0
  while ((m = RAW.exec(src)) !== null) {
    const client = m[1]
    const sql = src.slice(m.index, m.index + SQL_WINDOW)
    TABLE_IN_SQL.lastIndex = 0
    let touchesPolicied = false
    let t: RegExpExecArray | null
    while ((t = TABLE_IN_SQL.exec(sql)) !== null) {
      if (tables.has(t[1])) {
        touchesPolicied = true
        break
      }
    }
    if (!touchesPolicied) continue
    if (client === 'tx') converted++
    else onModuleClient.set(rel, (onModuleClient.get(rel) ?? 0) + 1)
  }
}

const budget = new Map(REMAINING.map((r) => [r.file, r]))
const unlisted: [string, number][] = []
const grown: [string, number, number][] = []
const shrunk: [string, number, number][] = []

for (const [file, sites] of onModuleClient) {
  const entry = budget.get(file)
  if (!entry) {
    unlisted.push([file, sites])
  } else if (sites > entry.sites) {
    grown.push([file, entry.sites, sites])
  } else if (sites < entry.sites) {
    shrunk.push([file, entry.sites, sites])
  }
}

const remainingSites = [...onModuleClient.values()].reduce((a, b) => a + b, 0)
const total = converted + remainingSites
const percent = total === 0 ? 0 : Math.round((converted / total) * 100)

console.log(
  `check:tenant-conversion: ${converted} of ${total} sites in a tenant transaction (${percent}%)`
)
console.log(`  ${remainingSites} on the module client, across ${onModuleClient.size} file(s)`)

if (LIST_MODE) {
  for (const { file, reason } of REMAINING) {
    const sites = onModuleClient.get(file) ?? 0
    if (sites === 0) continue
    console.log(`\n  ${sites}  ${file}`)
    console.log(`      ${reason}`)
  }
}

for (const [file, before, after] of shrunk) {
  console.log(`  ${file}: ${before} -> ${after}. Lower the number in this file.`)
}

let failed = false

for (const [file, sites] of unlisted) {
  console.error(`\n[tenant-conversion] ${file}: ${sites} quer${sites === 1 ? 'y' : 'ies'} on the module client`)
  console.error('  Wrap them in withTenant(organizationId, (tx) => ...). If the tenant is genuinely')
  console.error('  unknowable, add the file to REMAINING in scripts/check-tenant-conversion.ts with')
  console.error('  a reason, and record the class in ADR-014.')
  failed = true
}

for (const [file, before, after] of grown) {
  console.error(`\n[tenant-conversion] ${file}: ${before} allowed, ${after} found`)
  console.error('  New queries in a file that was already carrying exceptions. Convert them, or')
  console.error('  raise the number here with a reason that covers the new ones too.')
  failed = true
}

if (failed) process.exit(1)
console.log('  everything on the module client is listed with a reason.')
