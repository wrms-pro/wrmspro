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
 * What happens to a query the day `DATABASE_URL` points at an unprivileged role.
 *
 * This field exists because the reason field was not enough, and the gap was
 * not obvious. "Platform-wide totals, cross-tenant on purpose" is a true
 * statement about *intent* and says nothing about whether the policies will let
 * the query through — and `getAdminStats` would have reported zero
 * subscriptions and zero revenue on a platform full of paying customers,
 * because `count` on a policy-filtered table returns 0 rather than failing.
 * Three other entries had the same shape.
 *
 * So every exception now declares its behaviour under RLS, and the summary
 * prints the ones that break. That list is the switch-over checklist: turning
 * the policies on is safe exactly when it is empty or every entry on it has a
 * migration someone has actually run.
 *
 *   works    — the query touches no policied table, or has nothing to find.
 *   degrades — it returns nothing and the product carries on visibly poorer
 *              (a missing logo, a default theme). Nobody loses data.
 *   breaks   — it returns nothing and something silently stops working.
 */
type UnderRls = 'works' | 'degrades' | 'breaks'

/**
 * What is still on the module client, and why.
 *
 * `sites` is the count as of the last time someone looked. Reasons are not
 * decoration: an entry with no reason anybody can restate is an entry that
 * should have been converted.
 */
const REMAINING: {
  file: string
  sites: number
  reason: string
  underRls: UnderRls
  /** For `breaks` and `degrades`: what has to happen before the switch. */
  migration?: string
}[] = [
  // ── ADR-014 class 3: platform sweeps ──────────────────────────────────────
  //
  // Resolved: every sweep now lists organisations and declares each in turn,
  // via lib/cron/for-each-organization.ts. Nothing is left in this class. The
  // audit log needed one thing more — a policy arm for the rows that have no
  // organisation at all, since the tenant policy can neither insert nor read
  // them; see PLATFORM_SCOPED in scripts/generate-rls-policies.ts.
  {
    file: 'app/api/webhooks/subscription/route.ts',
    sites: 4,
    reason:
      'Subscriptions created before checkout set organizationId metadata have only Stripe\'s own ' +
      'id to match on, and no organisation to declare. Documented at the call site. Every event ' +
      'carrying the metadata already takes a scoped path beside these.',
    underRls: 'breaks',
    migration:
      'Backfill organizationId into the metadata of existing Stripe subscriptions, then these ' +
      'branches become unreachable and can be deleted. Needs Stripe API access; until then a ' +
      'legacy subscription silently stops syncing status, so it would keep working after ' +
      'cancellation.',
  },

  // ── ADR-014 class 2: provider webhooks ────────────────────────────────────
  //
  // The remaining site in each is the lookup that discovers which workshop the
  // request belongs to. It cannot be scoped by the thing it is finding.
  //
  // The three SMS handlers used to have a copy each. They now share one, and
  // it prefers a scoped lookup when the URL carries `org` -- so the exception
  // below is the legacy URL shape, not the current one.
  {
    file: 'features/sms/Lib/resolveInboundOrganization.ts',
    sites: 1,
    reason:
      'ADR-014 class 2: the fallback for webhook URLs issued before they carried `org`. ' +
      'The scoped path beside it is what new URLs use; this one warns and will stop ' +
      'resolving under RLS, which is the migration signal.',
    underRls: 'breaks',
    migration:
      'Every workshop that configured SMS before this change re-copies its webhook URL from ' +
      'Settings -> SMS and pastes it into the provider console; the new URL carries `org`. ' +
      'Each inbound message on an old URL logs a warning naming the organisation, so the list ' +
      'of who still needs to is in the logs. Until they do, their inbound SMS is rejected.',
  },
  {
    file: 'app/api/webhooks/vipps/route.ts',
    sites: 1,
    reason: 'ADR-014 class 2: a callback with no metadata finds its org through a record id.',
    underRls: 'degrades',
    migration:
      'Reached only when Vipps sends a callback with no metadata, which is a fallback for a ' +
      'shape we no longer generate. The primary path reads metadata.orgId and is scoped. A ' +
      'callback that lands here is a payment left unrecorded, not a wrong one.',
  },

  // ── ADR-014 class 4: one user, several organisations ──────────────────────
  //
  // Resolved: both loop with withTenant per organisation. The collapsed
  // `organizationId: { in: [...] }` form is the one shape a policy comparing
  // against a single `app.current_organization` cannot express.

  // ── Auth context, per request ─────────────────────────────────────────────
  {
    file: 'lib/cached-session.ts',
    sites: 1,
    reason:
      'Reads the member\'s custom role and permissions to build the auth context every page ' +
      'starts from. It used to be a relation select on the membership query, equally ' +
      'unscoped but invisible to this gate. It stays off withTenant because that adds ' +
      'BEGIN, set_config and COMMIT -- three round trips on every navigation, which is the ' +
      'cross-region latency tester issues 4-5 were about.',
    underRls: 'breaks',
    migration:
      'Under RLS the role read returns null. Authorisation keys off roleId, so that fails ' +
      'closed -- a member with a custom role is denied everything, never granted more -- but ' +
      'those members are locked out. Before the switch, read the role inside the same ' +
      'withTenant as the first tenant query of the request, or give `roles` and ' +
      '`role_permissions` a policy arm the membership row\'s organisation satisfies.',
  },

  // ── No tenant to declare ──────────────────────────────────────────────────
  {
    file: 'app/(public)/auth/layout.tsx',
    sites: 1,
    reason: 'Sign-in page: nobody has signed in, so there is no organisation. Allowlisted.',
    underRls: 'degrades',
    migration:
      'The sign-in page loses its custom logo and falls back to the default. Cosmetic, and the ' +
      'real fix is the same one the public logo route needs: make the public surface ' +
      'tenant-aware by domain or slug, at which point both become scoped reads.',
  },
  {
    file: 'app/api/public/logo/route.ts',
    sites: 1,
    reason: 'Serves whichever workshop\'s logo it finds first. Allowlisted, and a known wart.',
    underRls: 'degrades',
    migration:
      'Returns no logo instead of the wrong workshop\'s. Arguably an improvement: on a ' +
      'multi-tenant deployment this currently serves every workshop the same logo, whichever ' +
      'one it happened to find.',
  },
  {
    file: 'features/admin/Actions/getAdminStats.ts',
    sites: 1,
    reason:
      'Counts users and organizations -- both tenant roots, no policy, nothing to declare. ' +
      'The subscription totals beside them used to be here too, and would have reported ' +
      'zero revenue under RLS; they iterate organisations now.',
    underRls: 'works',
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

// What the switch-over actually costs, which the reasons above do not say.
// Counted from the entries that still match a query, so it cannot drift from
// the list the way a hand-written summary would.
const live = REMAINING.filter((r) => (onModuleClient.get(r.file) ?? 0) > 0)
const breaks = live.filter((r) => r.underRls === 'breaks')
const degrades = live.filter((r) => r.underRls === 'degrades')

console.log(
  `  under RLS: ${breaks.length} break, ${degrades.length} degrade, ` +
    `${live.length - breaks.length - degrades.length} unaffected`
)

if (breaks.length > 0) {
  console.log('\n  These stop working the day DATABASE_URL points at an unprivileged role:')
  for (const entry of breaks) {
    console.log(`    ${entry.file}`)
    console.log(`      ${entry.migration ?? 'no migration recorded'}`)
  }
  console.log('\n  Not a build failure -- each is recorded and has a migration. It is the')
  console.log('  checklist for the switch, and it should be empty before the switch is made.')
}

if (LIST_MODE) {
  for (const { file, reason, underRls, migration } of REMAINING) {
    const sites = onModuleClient.get(file) ?? 0
    if (sites === 0) continue
    console.log(`\n  ${sites}  ${file}  [${underRls} under RLS]`)
    console.log(`      ${reason}`)
    if (migration) console.log(`      MIGRATION: ${migration}`)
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
