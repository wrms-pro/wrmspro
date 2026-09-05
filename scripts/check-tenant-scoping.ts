/**
 * Tenant-scoping gate.
 *
 *   npm run check:tenancy            # fail on any unscoped query
 *   npm run check:tenancy -- --list  # print every finding, including allowed ones
 *
 * Multi-tenancy in this system is enforced by convention: each query is
 * expected to carry `organizationId`, or to sit behind a fetch that already
 * checked it. The convention currently holds -- an audit of roughly 1,100
 * Prisma calls found only a handful of mutations without either -- but nothing
 * *makes* it hold. The 1,101st query is one forgotten clause away from serving
 * one workshop's invoices to another, and no test would notice.
 *
 * This is that missing check. It reads the tenant-owned model list straight
 * from schema.prisma, so a new model with an `organizationId` column is covered
 * the day it is added rather than the day someone remembers to update a list.
 *
 * It is intentionally a static check with an explicit allowlist rather than a
 * clever one. A tenancy gate that is hard to reason about gets bypassed.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { withoutComments } from './strip-comments.ts'

const ROOT = process.cwd()
const SRC = join(ROOT, 'src')
const SCHEMA = join(ROOT, 'prisma', 'schema.prisma')

/** Operations that read or write rows and therefore need a tenant filter. */
const SCOPED_OPERATIONS = [
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'update',
  'updateMany',
  'delete',
  'deleteMany',
  'upsert',
  'count',
  'aggregate',
  'groupBy',
]

/**
 * Queries that legitimately span organisations, each with the reason.
 *
 * Anything added here is a deliberate exception a reviewer has agreed to, not
 * a way to silence the check. Keyed by `path:symbol` so moving a line does not
 * invalidate it, and so the entry has to name what it is excusing.
 */
const ALLOWLIST: Array<{ file: string; reason: string }> = [
  // --- Provider webhooks: the tenant is what the query is looking up ------
  //
  // ADR-014 class 2. A provider calls us with its own identifier and no
  // organisation, so finding the workshop IS the query. Stripe was solved by
  // reading subscription metadata; these four have nothing equivalent -- the
  // webhook secret is itself the organisation's credential.
  //
  // These were invisible until the classifier was fixed to read the `where`
  // clause: each selects organizationId, and selecting it used to count as
  // filtering on it.
  {
    file: 'app/api/webhooks/sms/twilio/route.ts',
    reason:
      'Finds the organisation by its own inbound webhook secret. The secret is the ' +
      'credential and the lookup is what identifies the tenant. ADR-014 class 2.',
  },
  {
    file: 'app/api/webhooks/sms/telnyx/route.ts',
    reason: 'Same as the Twilio route: the webhook secret identifies the tenant. ADR-014 class 2.',
  },
  {
    file: 'app/api/webhooks/sms/vonage/route.ts',
    reason: 'Same as the Twilio route: the webhook secret identifies the tenant. ADR-014 class 2.',
  },
  {
    file: 'app/api/webhooks/vipps/route.ts',
    reason:
      'Vipps returns a payment reference carrying a service-record id; the record is read to ' +
      'learn which organisation the payment belongs to. ADR-014 class 2.',
  },

  // --- Platform sweeps ----------------------------------------------------
  //
  // ADR-014 class 3, and the open decision. Each reads across every
  // organisation because that is the job.
  {
    file: 'lib/cron/check-licenses.ts',
    reason: 'Revalidates the licence key of every organisation against wrms-pro.com. ADR-014 class 3.',
  },
  {
    file: 'lib/cron/low-stock-alerts.ts',
    reason: 'Finds the organisations that opted into low-stock digests. ADR-014 class 3.',
  },
  {
    file: 'lib/cron/reminder-alerts.ts',
    reason: 'Finds reminders due across all tenants, then notifies each. ADR-014 class 3.',
  },
  {
    file: 'lib/cron/scheduled-messages.ts',
    reason: 'Finds messages due across all tenants, then dispatches each. ADR-014 class 3.',
  },
  {
    file: 'features/status-reports/Actions/cleanupExpiredReports.ts',
    reason: 'Expiry sweep across all tenants; scoping it would leave other tenants uncleaned.',
  },

  // --- A real cross-tenant read, kept visible ------------------------------
  {
    file: 'app/api/public/logo/route.ts',
    reason:
      'Serves a workshop logo before anyone is authenticated, so no tenant is known. It takes ' +
      'the FIRST organisation that has one -- on a multi-tenant deployment that means every ' +
      'workshop shows the same logo. The same caveat is recorded for auth/layout.tsx: worth ' +
      'revisiting when the public surface becomes tenant-aware by domain or slug.',
  },

  {
    file: 'lib/cron/cleanup-audit-logs.ts',
    reason: 'Retention sweep is deliberately platform-wide; it deletes by age across all tenants.',
  },
  {
    file: 'lib/cron/cleanup-portal-sessions.ts',
    reason: 'Expiry sweep across all tenants; scoping it would leave other tenants uncleaned.',
  },
  {
    file: 'lib/cron/check-subscriptions.ts',
    reason: 'Reconciles Stripe state for every organisation.',
  },
  {
    file: 'lib/cron/report-schedules.ts',
    reason: 'Scans all tenants for due schedules, then scopes per schedule.',
  },
  {
    file: 'features/webhooks/Lib/deliver.ts',
    reason: 'Background delivery worker acting on an already-scoped webhook row.',
  },
  {
    file: 'lib/auth.ts',
    reason:
      'Runs during sign-up, before any tenant exists. Looks up a pending invitation by email.',
  },
  {
    file: 'features/settings/Actions/deleteAccount.ts',
    reason:
      'Account deletion clears the user\'s pending invitations across every organisation, by email.',
  },
  {
    file: 'app/(public)/auth/layout.tsx',
    reason:
      'Sign-in page branding, rendered before anyone is authenticated so no tenant is known. ' +
      'Selects only { id } to test existence. NOTE: on a multi-tenant deployment this means the ' +
      'sign-in page shows a logo if ANY organisation has one -- worth revisiting when the ' +
      'sign-in page becomes tenant-aware (per-domain or per-slug).',
  },
]

/** Models with no tenant column of their own; they are reached through a parent. */
const CHILD_MODEL_HINT =
  'has no organizationId of its own -- scope it through its parent relation, e.g. ' +
  '{ where: { id, serviceRecord: { organizationId } } }'

type Finding = {
  file: string
  line: number
  model: string
  operation: string
  allowed: boolean
  reason?: string
}

/** Models that carry an organizationId column, read from the schema. */
function tenantOwnedModels(): Set<string> {
  const schema = readFileSync(SCHEMA, 'utf8')
  const models = new Set<string>()
  const blocks = schema.split(/^model /m).slice(1)
  for (const block of blocks) {
    const name = block.slice(0, block.indexOf(' ')).trim()
    const body = block.slice(0, block.indexOf('\n}'))
    if (/^\s+organizationId\s+String/m.test(body)) {
      // Prisma model name -> client accessor (Customer -> customer).
      models.add(name.charAt(0).toLowerCase() + name.slice(1))
    }
  }
  return models
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      // Generated client and tests are not application query sites.
      if (entry === 'generated' || entry === '__tests__') continue
      sourceFiles(full, out)
    } else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
      out.push(full)
    }
  }
  return out
}

/** Text of the balanced (...) argument list starting at an opening paren. */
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
 * How a query is scoped, if it is.
 *
 * `organizationId` is the direct case. The others are genuinely safe but scope
 * by something other than the tenant column, and are worth naming separately so
 * the report says which kind of safety is being relied on rather than lumping
 * them all under "fine".
 */
type Scope =
  | 'organizationId'
  | 'several-organizations'
  | 'enclosing-org-check'
  | 'capability-token'
  | 'user-owned'
  | 'super-admin'
  | null

/**
 * The named clause's object, brace-matched.
 *
 * `args.includes('organizationId')` is true of a `select`, an `orderBy` and a
 * `data` block as well as a `where`, and only the last of those decides which
 * rows a query touches. Reading the column is not filtering on it.
 */
const WORD_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_$'

function clause(args: string, name: string): string {
  // Found by scanning rather than by a regex, because the obvious
  // `new RegExp(\`\\b${name}\\s*:\`)` is one backslash away from compiling to
  // /wheres*:/ — which matches nothing, returns '' for every call, and quietly
  // reclassifies the entire codebase. It did exactly that once.
  let at = -1
  for (let i = args.indexOf(name); i !== -1; i = args.indexOf(name, i + 1)) {
    const before = i === 0 ? '' : args[i - 1]
    if (before && WORD_CHARS.includes(before)) continue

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

function classifyScope(source: string, callStart: number, args: string): Scope {
  // The filter, not a mention. This used to ask whether `organizationId`
  // appeared anywhere in the arguments, which credited 163 calls that only
  // selected, ordered by or wrote the column. Most were safe by some other
  // means -- a userId filter, a capability token -- but filed under the one
  // category nobody re-examines, which is exactly what this gate exists to
  // prevent: it reports *which* kind of safety is being relied on.
  // A filter naming *several* organisations is correctly scoped as an
  // application filter and cannot survive row-level security: the policy
  // compares against one `app.current_organization`, so a set of ids matches
  // at most the one that happens to be declared, and nothing at all when none
  // is. It fails closed and silently — fewer rows, no error — so it is
  // counted apart from the single-tenant case rather than filed with it.
  // Reported, not failed: it is legitimate today. ADR-014 class 4.
  if (/organizationId\s*:\s*\{\s*in\s*:/.test(clause(args, 'where'))) {
    return 'several-organizations'
  }

  if (clause(args, 'where').includes('organizationId')) return 'organizationId'

  // A create places the row in a tenant explicitly. There is no `where` to
  // filter, and the row cannot land anywhere else.
  if (clause(args, 'data').includes('organizationId')) return 'organizationId'

  // Share links and magic links are scoped by an unguessable token: possession
  // of the token IS the authorisation, so there is no tenant to check against.
  // The trailing class matches property shorthand too: `{ token }` is as
  // common in this codebase as `{ token: value }`.
  if (/\b(publicToken|token)\s*[,:}]/.test(args)) return 'capability-token'

  // Rows keyed to the caller's own user. Not a tenant filter, but it cannot
  // return another workshop's data either -- only this person's.
  //
  // Read from the `where` and the `data` rather than from the arguments as a
  // whole, for the same reason `organizationId` is: a `select: { userId: true }`
  // reads the column without filtering on it, and crediting that would file a
  // genuinely unscoped query under a heading nobody re-examines. That mistake
  // hid ten cross-tenant queries here once already.
  //
  // "Only this person's" is a statement about authorisation, not about
  // row-level security. A user who belongs to two workshops owns rows in both,
  // so a userId filter alone selects across tenants -- which is correct today
  // and returns nothing once a policy compares each row against one declared
  // organisation. Those sites are the ones still on the module client, which
  // is what `npm run check:tenant-escape` and the conversion count track.
  if (/\buserId\s*[,:}]/.test(clause(args, 'where'))) return 'user-owned'
  if (/\buserId\s*[,:}]/.test(clause(args, 'data'))) return 'user-owned'

  const functionStart = Math.max(
    source.lastIndexOf('export async function', callStart),
    source.lastIndexOf('export function', callStart),
    source.lastIndexOf('async function', callStart),
    // Server actions are usually a withAuth callback rather than a named function.
    source.lastIndexOf('withAuth(', callStart)
  )
  const scope = source.slice(functionStart < 0 ? 0 : functionStart, callStart)

  // Platform administration is cross-tenant by definition, and says so at the
  // call site by being wrapped in withSuperAdmin.
  if (source.slice(0, callStart).includes('withSuperAdmin')) return 'super-admin'

  // The dominant safe pattern: load the row filtered by organizationId, bail if
  // it is missing, then mutate by id. The mutation carries no filter and is
  // still correct, so the check has to look at the function around it.
  if (scope.includes('organizationId')) return 'enclosing-org-check'
  if (scope.includes('publicToken') || scope.includes('getCustomerSession')) {
    return 'capability-token'
  }

  return null
}

function main(): void {
  const listAll = process.argv.includes('--list')
  const models = tenantOwnedModels()
  const callPattern = new RegExp(
    `\\b(?:db|tx)\\.(${[...models].join('|')})\\.(${SCOPED_OPERATIONS.join('|')})\\s*\\(`,
    'g'
  )

  const findings: Finding[] = []
  const scopeCounts: Record<string, number> = {}

  for (const file of sourceFiles(SRC)) {
    // Comments stripped before anything is classified. classifyScope treats a
    // nearby `organizationId` as proof the query is scoped, and a comment
    // saying the word would satisfy that -- which for this gate is a false
    // negative, the direction that matters. Nothing currently depends on a
    // comment (measured: 161 enclosing checks, 0 comment-only), so this
    // reclassifies nothing today.
    const source = withoutComments(readFileSync(file, 'utf8'))
    const rel = relative(SRC, file).split(sep).join('/')

    for (const match of source.matchAll(callPattern)) {
      const [, model, operation] = match
      const openParen = match.index + match[0].length - 1
      const args = callArguments(source, openParen)

      const scope = classifyScope(source, match.index, args)
      if (scope) {
        scopeCounts[scope] = (scopeCounts[scope] ?? 0) + 1
        continue
      }

      const exemption = ALLOWLIST.find((entry) => rel === entry.file)
      findings.push({
        file: rel,
        line: source.slice(0, match.index).split('\n').length,
        model,
        operation,
        allowed: Boolean(exemption),
        reason: exemption?.reason,
      })
    }
  }

  const violations = findings.filter((f) => !f.allowed)
  const allowed = findings.filter((f) => f.allowed)

  // A gate that scans nothing reports no violations and passes. If the source
  // moves, a glob breaks, or the schema stops parsing, this is the difference
  // between a red build and a green one that checked nothing.
  const scanned = Object.values(scopeCounts).reduce((sum, n) => sum + n, 0) + findings.length
  if (models.size < 20 || scanned < 200) {
    report('')
    report(`Refusing to pass: found ${models.size} tenant-owned models and ${scanned}`)
    report('scoped queries. The codebase has far more than that, so this run')
    report('examined almost nothing -- a moved directory, a broken glob, or a')
    report('schema that no longer parses. Fix the scan, do not lower the floor.')
    process.exit(1)
  }

  // An allowlist entry that matches nothing is stale, and stale matters here:
  // the exemption is per file, so an entry left behind after its query was
  // fixed goes on exempting every new finding in that same file.
  const unusedAllowances = ALLOWLIST.filter(
    (entry) => !allowed.some((f) => f.file === entry.file)
  )
  if (unusedAllowances.length > 0) {
    report('')
    report('These documented exceptions no longer match a query. Remove them --')
    report('while they are listed, the file they name is exempt from new findings:')
    report('')
    for (const entry of unusedAllowances) report(`  ${entry.file}`)
    process.exit(1)
  }

  report(`Tenant scoping: checked ${models.size} tenant-owned models across src/`)
  for (const [kind, count] of Object.entries(scopeCounts).sort()) {
    report(`  scoped by ${kind}: ${count}`)
  }
  report(`  allowed cross-tenant queries: ${allowed.length}`)
  report(`  violations: ${violations.length}`)

  if (listAll && allowed.length > 0) {
    report('')
    report('Allowed (documented exceptions):')
    for (const f of allowed) {
      report(`  ${f.file}:${f.line}  db.${f.model}.${f.operation}`)
      report(`      ${f.reason}`)
    }
  }

  if (violations.length > 0) {
    report('')
    report('Queries on tenant-owned models with no organizationId filter and no')
    report('enclosing ownership check. Each one can read or write another')
    report("workshop's data:")
    report('')
    for (const f of violations) {
      report(`  ${f.file}:${f.line}  db.${f.model}.${f.operation}`)
    }
    report('')
    report('Fix by filtering the query:      { where: { id, organizationId } }')
    report('or by loading it first:          findFirst({ where: { id, organizationId } })')
    report(`A child model such as servicePart ${CHILD_MODEL_HINT}`)
    report('')
    report('If a query is genuinely cross-tenant, add it to ALLOWLIST in this')
    report('script with the reason.')
    process.exit(1)
  }

  report('')
  report('No unscoped queries.')
}

function report(line: string): void {
  // biome-ignore lint/suspicious/noConsole: this script's output is its product
  console.warn(line)
}

main()
