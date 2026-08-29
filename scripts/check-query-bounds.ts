/**
 * Unbounded-query gate.
 *
 *   npm run check:queries
 *   npm run check:queries -- --list   # include the documented exceptions
 *
 * The Phase 0 audit found that 74% of `findMany` calls carry no `take`. Most of
 * that is fine and always will be: a job's line items, an organisation's
 * settings, a lookup table. Requiring `take` everywhere would be noise, and a
 * noisy gate gets switched off.
 *
 * What actually matters is narrower: a query on a table that **grows with
 * usage**, scoped only to the tenant, with no bound. That returns every
 * customer, invoice or audit entry the workshop has ever had. It is fast on a
 * demo database and gets slower every day a workshop uses the product, which is
 * the worst shape of performance bug -- it passes review, passes staging, and
 * degrades in production in proportion to how successful the customer is.
 *
 * A query is considered bounded if it has any of:
 *   - `take`
 *   - a narrowing filter (a specific id, or a parent's id)
 *   - a date window (gte/lte/gt/lt), which bounds a report in practice
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const ROOT = process.cwd()
const SRC = join(ROOT, 'src')
const SCHEMA = join(ROOT, 'prisma', 'schema.prisma')

/**
 * Models whose row count grows with usage, rather than with configuration.
 *
 * Derived from the schema by exclusion: a model is treated as growing unless it
 * is one of the fixed-size, per-organisation configuration tables listed here.
 * That way a new model is covered by default -- the safer direction to be wrong
 * in, since the cost of a false positive is one allowlist entry with a reason,
 * and the cost of a false negative is a query that degrades in production.
 */
const CONFIGURATION_MODELS = new Set([
  'appSetting',
  'systemSetting',
  'organization',
  'organizationMember',
  'role',
  'permission',
  'user',
  'technician',
  'workBay',
  'laborPreset',
  'laborPresetItem',
  'laborPresetPart',
  'inspectionTemplate',
  'inspectionTemplateSection',
  'inspectionTemplateItem',
  'customFieldDefinition',
  'dashboardWidget',
  'subscriptionPlan',
  'subscription',
  'webhook',
  'reportSchedule',
  'tireWarehouse',
  'tireLocation',
  'inventoryPart',
  'teamInvitation',
  'recurringInvoice',
  'recurringPart',
  'recurringLabor',
])

/**
 * Queries that are unbounded on purpose, each with the reason.
 *
 * Two kinds, kept visibly apart. "Bulk by design" is correct and closed.
 * "Known debt" is a real problem that has not been fixed -- listing it here
 * keeps the gate green without pretending the issue is not there.
 */
const ALLOWLIST: Array<{ file: string; reason: string; debt?: boolean }> = [
  {
    file: 'app/api/protected/backup/export/route.ts',
    reason: 'A backup that paginated would not be a backup. Bulk by design.',
  },
  {
    file: 'features/settings/Actions/deleteContent.ts',
    reason: 'Bulk delete has to find every row it is deleting.',
  },
  {
    file: 'lib/delete-user-data.ts',
    reason: 'Account deletion has to find every row it is deleting.',
  },
  {
    file: 'features/customers/Actions/customerActions.ts',
    debt: true,
    reason:
      'Three unbounded reads. backfillCustomerNumbers is a one-off migration and fine. ' +
      'The next-customer-number lookup fetches every numbered customer to compute max+1 on ' +
      'EVERY customer creation -- it cannot simply order by customerNumber because the column ' +
      'is a String and "9" sorts above "10", which is why it was written this way. ' +
      'getCustomers() returns every customer with no pagination, but has NO production call ' +
      'sites -- only tests reference it; getCustomersPaginated is what the UI uses.',
  },
  {
    file: 'features/audit/Actions/auditActions.ts',
    debt: true,
    reason:
      'Three distinct() scans over audit_logs to populate filter dropdowns, run on every load ' +
      'of the audit screen. Retention is 365 days, so this scans up to a year of audit history ' +
      'to produce a list of perhaps twenty action names. Wants a bounded window or a cached ' +
      'summary; left as recorded debt rather than changed without a database to measure against.',
  },
]

type Finding = { file: string; line: number; model: string }

function report(line = ''): void {
  // biome-ignore lint/suspicious/noConsole: this script's output is its product
  console.warn(line)
}

/** Every model in the schema, as its Prisma client accessor. */
function schemaModels(): string[] {
  const schema = readFileSync(SCHEMA, 'utf8')
  return [...schema.matchAll(/^model (\w+) \{/gm)].map(
    (m) => m[1].charAt(0).toLowerCase() + m[1].slice(1)
  )
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (entry === 'generated' || entry === '__tests__') continue
      sourceFiles(full, out)
    } else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
      out.push(full)
    }
  }
  return out
}

function callArguments(source: string, openParen: number): string {
  let depth = 0
  for (let i = openParen; i < source.length; i++) {
    if (source[i] === '(') depth++
    else if (source[i] === ')') {
      depth--
      if (depth === 0) return source.slice(openParen + 1, i)
    }
  }
  return ''
}

/**
 * Whether the query limits how many rows it can return.
 *
 * The character classes accept property shorthand: `{ vehicleId }` bounds a
 * query exactly as `{ vehicleId: x }` does, and matching only the latter is how
 * a checker like this reports a pile of false positives on its first run.
 */
function isBounded(args: string): boolean {
  if (/\btake\s*:/.test(args)) return true
  // A specific record, or a parent's. organizationId and userId do not narrow:
  // they are the tenant and the actor, not a bound on the result.
  if (/\b(?!organizationId\b|userId\b)\w+Id\s*[,:}\n]/.test(args)) return true
  if (/\bid\s*[,:}]/.test(args)) return true
  // A date window bounds a report in practice.
  if (/\b(gte|lte|gt|lt)\s*:/.test(args)) return true
  return false
}

function main(): void {
  const listAll = process.argv.includes('--list')
  const growthModels = schemaModels().filter((m) => !CONFIGURATION_MODELS.has(m))
  const pattern = new RegExp(`\\bdb\\.(${growthModels.join('|')})\\.findMany\\s*\\(`, 'g')

  const violations: Finding[] = []
  const allowed: Finding[] = []
  let checked = 0

  for (const file of sourceFiles(SRC)) {
    const source = readFileSync(file, 'utf8')
    const rel = relative(SRC, file).split(sep).join('/')

    for (const match of source.matchAll(pattern)) {
      checked++
      const args = callArguments(source, match.index + match[0].length - 1)
      if (isBounded(args)) continue

      const finding = {
        file: rel,
        line: source.slice(0, match.index).split('\n').length,
        model: match[1],
      }
      if (ALLOWLIST.some((entry) => rel === entry.file)) allowed.push(finding)
      else violations.push(finding)
    }
  }

  const debt = ALLOWLIST.filter((entry) => entry.debt)

  // Same reasoning as check-tenant-scoping: no findMany calls found means the
  // scan broke, not that the codebase stopped querying.
  if (checked < 50 || growthModels.length < 20) {
    report('')
    report(`Refusing to pass: ${checked} findMany calls across ${growthModels.length}`)
    report('growth models. Both numbers should be far higher, so this run')
    report('examined almost nothing. Fix the scan, do not lower the floor.')
    process.exit(1)
  }

  const unusedAllowances = ALLOWLIST.filter(
    (entry) => !allowed.some((f) => f.file === entry.file)
  )
  if (unusedAllowances.length > 0) {
    report('')
    report('These files are allowlisted but no longer have an unbounded read.')
    report('Remove them: the exemption is per file, so each one silently covers')
    report('any new unbounded query added to that file.')
    report('')
    for (const entry of unusedAllowances) report(`  ${entry.file}`)
    process.exit(1)
  }

  report(`Query bounds: ${checked} findMany calls on ${growthModels.length} growth models`)
  report(`  documented exceptions: ${allowed.length}`)
  report(`  violations: ${violations.length}`)
  if (debt.length > 0) {
    report(`  of the exceptions, ${debt.length} file(s) are recorded DEBT, not resolved`)
  }

  if (listAll) {
    report()
    for (const entry of ALLOWLIST) {
      report(`  ${entry.debt ? 'DEBT ' : 'OK   '}${entry.file}`)
      report(`      ${entry.reason}`)
    }
  }

  if (violations.length > 0) {
    report()
    report('Unbounded reads on tables that grow with usage. These return every')
    report('row a workshop has ever created, and get slower every day the')
    report('product is used:')
    report()
    for (const v of violations) {
      report(`  ${v.file}:${v.line}  db.${v.model}.findMany`)
    }
    report()
    report('Add `take` (with `skip` for pagination), narrow to a parent record,')
    report('or bound by a date window. If it is genuinely bulk work, add it to')
    report('ALLOWLIST in this script with the reason.')
    process.exit(1)
  }

  report()
  report('No unbounded reads on growth tables.')
}

main()
