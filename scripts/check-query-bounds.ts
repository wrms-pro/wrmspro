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

  // --- Surfaced when this check stopped reading a `select` as a bound -------
  //
  // isBounded tested the whole argument string, so an `include` containing
  // `id:` made an unbounded query look bounded. These were all present and
  // uncounted; none is new.
  {
    file: 'features/settings/Actions/applyTaxRateToExisting.ts',
    reason:
      'A bulk retotal has to find every record it is retotalling, the same as the bulk delete ' +
      'above. It already runs under an extended transaction timeout for that reason.',
  },
  {
    file: 'features/vehicles/Actions/vehicleActions.ts',
    debt: true,
    reason:
      'The vehicles list loads every vehicle in the workshop, with a customer join and two ' +
      'counts per row. Fine at 50 vehicles, not at 5,000. Needs pagination in the action and ' +
      'the page together.',
  },
  {
    file: 'features/customers/Actions/customerActions.ts',
    debt: true,
    reason: 'Three customer lists, none paginated. Same shape and same fix as the vehicles list.',
  },
  {
    file: 'features/vehicles/Actions/reminderActions.ts',
    debt: true,
    reason: 'Loads every reminder for the workshop, with vehicle and customer joins.',
  },
  {
    file: 'features/vehicles/Actions/predictedMaintenanceActions.ts',
    debt: true,
    reason:
      'Reads every vehicle twice to predict service intervals. Grows with the fleet and runs on ' +
      'a page load.',
  },
  {
    file: 'features/reports/Lib/reportQueries.ts',
    debt: true,
    reason:
      'Two customer reports read every customer to aggregate in JS. The rest of this file is ' +
      'date-bounded; these two are not, and the aggregate belongs in SQL.',
  },
  {
    file: 'features/inventory/Actions/purchaseOrderActions.ts',
    debt: true,
    reason: 'The purchase-order list is unpaginated. New in Phase 4, so it starts with the debt.',
  },
  {
    file: 'app/(authenticated)/billing/recurring/page.tsx',
    debt: true,
    reason: 'Loads every vehicle to populate a picker. A search endpoint would serve it better.',
  },
  {
    file: 'features/settings/Actions/deleteContent.ts',
    reason: 'Bulk delete has to find every row it is deleting.',
  },
  {
    file: 'lib/delete-user-data.ts',
    reason: 'Account deletion has to find every row it is deleting.',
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
 * The named clause's object, brace-matched.
 *
 * A scan rather than a regex, for the reason recorded in check-tenant-scoping:
 * one lost backslash turns a word-boundary pattern into something that matches
 * nothing, and here that would report every query as unbounded rather than
 * failing loudly.
 */
function clause(args: string, name: string): string {
  const WORD = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_$'
  let at = -1
  for (let i = args.indexOf(name); i !== -1; i = args.indexOf(name, i + 1)) {
    const before = i === 0 ? '' : args[i - 1]
    if (before && WORD.includes(before)) continue
    let after = i + name.length
    while (after < args.length && (args[after] === ' ' || args[after] === '\n')) after++
    if (args[after] !== ':') continue
    at = i
    break
  }
  if (at === -1) return ''
  const open = args.indexOf('{', at)
  if (open === -1) return ''
  let depth = 0
  for (let i = open; i < args.length; i++) {
    if (args[i] === '{') depth++
    else if (args[i] === '}') {
      depth--
      if (depth === 0) return args.slice(open, i + 1)
    }
  }
  return args.slice(open)
}

/**
 * Whether the query limits how many rows it can return.
 *
 * The character classes accept property shorthand: `{ vehicleId }` bounds a
 * query exactly as `{ vehicleId: x }` does, and matching only the latter is how
 * a checker like this reports a pile of false positives on its first run.
 */
function isBounded(allArgs: string): boolean {
  // `take` is a sibling of `where`, so it counts wherever it appears.
  if (/\btake\s*:/.test(allArgs)) return true

  // Everything below has to be in the filter. A `select`, `include` or
  // `orderBy` routinely contains `id:` and `vehicleId:` without narrowing
  // anything: `findMany({ where: { organizationId }, include: { customer: {
  // select: { id: true } } } })` returns every row the workshop has, and used
  // to read as bounded because of that `id:`. Thirty-six calls were credited
  // that way — the same mention-read-as-filter mistake as check:tenancy's.
  const args = clause(allArgs, 'where')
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
  // Both clients. A pattern anchored on `db` alone stops seeing queries
  // one file at a time as the tenancy conversion moves them to `tx`, and
  // the vacuity guard below only fires at zero -- so the check would have
  // reported healthy all the way down to nothing.
  const pattern = new RegExp(`\\b(?:db|tx)\\.(${growthModels.join('|')})\\.findMany\\s*\\(`, 'g')

  const violations: Finding[] = []
  const allowed: Finding[] = []
  let checked = 0

  for (const file of sourceFiles(SRC)) {
    // Block comments stripped first: `withTenant`'s own documentation shows a
    // `tx.serviceRecord.findMany` in an example, and a scanner that reads
    // documentation as code reports the example rather than any real query.
    const source = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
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
      report(`  ${v.file}:${v.line}  ${v.model}.findMany`)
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
