/**
 * Module-client-inside-a-tenant-block gate.
 *
 * A `withTenant` block opens a transaction and declares the organisation to
 * Postgres inside it. Reaching for the module-level `db` from within that block
 * leaves the transaction: the query runs on a different connection, with no
 * `app.current_organization` set, and outside the atomicity of the writes
 * around it.
 *
 * Nothing else catches this. It typechecks — `db` is in scope and correct.
 * `check:tenancy` passes — the query carries an `organizationId` filter.
 * `check:network-in-tx` passes — it is not a network call. And at runtime
 * today it behaves identically, because row-level security is not yet
 * enforced. The day `DATABASE_URL` points at the unprivileged role, every one
 * of these reads nothing and every one of these writes is refused.
 *
 * It found one in the tree when it was written: `settingsActions` called
 * `armFeatureHints(db, ...)` from inside a `withTenant` block, so the helper
 * that arms a feature hint read and wrote on an undeclared connection. That is
 * why the check looks for the bare identifier and not only `db.model.op()` —
 * the escape was an argument, not a call.
 *
 * Run:  npm run check:tenant-escape
 *       npm run check:tenant-escape -- --list   (print without failing)
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { codeMask, lineOf, sourceFiles, withTenantRanges } from './lib/tenant-blocks.ts'

const ROOT = process.cwd()
const SRC = join(ROOT, 'src')
const LIST_MODE = process.argv.includes('--list')

/**
 * Models with no row-level policy, which therefore have no tenant to declare.
 *
 * `users` and `organizations` are global on purpose: one account can belong to
 * several workshops, and a workshop has to be able to read its own row. A
 * policy on either would be wrong rather than merely unnecessary, so reading
 * them on the module client from inside a block is correct and common —
 * twelve places do it today.
 */
const UNPOLICIED = new Set(['user', 'organization'])

/** `db` as an identifier: not `.db`, not `someDb`, not `dbThing`. */
const MODULE_CLIENT = /(?<![\w$.])db(?![\w$])/g

/** What follows it, if it is a model accessor. */
const ACCESSOR = /^\s*\.\s*([A-Za-z_$][\w$]*)/

/**
 * Stands in for the accessor when `db` is handed to something else instead of
 * being queried -- `armFeatureHints(db, ...)`, which is the shape this gate
 * was written for. The angle brackets make it something ACCESSOR, which
 * matches identifiers only, can never produce.
 */
const PASSED_ALONG = '<passed along>'

interface Finding {
  file: string
  line: number
  text: string
  accessor: string
}

/**
 * Allowlist: `file:line` where the module client inside a block is intentional
 * and reviewed. Add entries here with a reason rather than removing the check.
 */
const ALLOWLIST: string[] = []

const findings: Finding[] = []
let scanned = 0
let blocksSeen = 0
let unpoliciedSeen = 0

for (const file of sourceFiles(SRC, { readdirSync, statSync }, join)) {
  const src = readFileSync(file, 'utf8')
  if (!src.includes('withTenant')) continue
  scanned++

  const mask = codeMask(src)
  const ranges = withTenantRanges(src, mask, () => {
    console.error(`[tenant-escape] unbalanced withTenant( in ${relative(ROOT, file)}`)
  })
  blocksSeen += ranges.length
  if (ranges.length === 0) continue

  const lines = src.split('\n')

  MODULE_CLIENT.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = MODULE_CLIENT.exec(src)) !== null) {
    const at = m.index
    if (!mask[at]) continue
    if (!ranges.some(([start, end]) => at > start && at < end)) continue

    const accessor = ACCESSOR.exec(src.slice(m.index + 2, m.index + 40))?.[1] ?? PASSED_ALONG
    if (UNPOLICIED.has(accessor)) {
      unpoliciedSeen++
      continue
    }

    const line = lineOf(src, at)
    if (lines[line - 1].includes('// tenant-escape: intentional')) continue
    findings.push({
      file: relative(ROOT, file),
      line,
      text: lines[line - 1].trim(),
      accessor,
    })
  }
}

const violations = findings.filter((f) => !ALLOWLIST.includes(`${f.file}:${f.line}`))

for (const v of violations) {
  const what =
    v.accessor === PASSED_ALONG ? 'the module client, passed along' : `db.${v.accessor}`
  console.error(`[tenant-escape] ${v.file}:${v.line} — ${what}`)
  console.error(`  > ${v.text}`)
}

console.log(
  `check:tenant-escape: ${blocksSeen} withTenant block(s) in ${scanned} file(s), ` +
    `${unpoliciedSeen} allowed read(s) of users/organizations`
)
if (blocksSeen === 0) {
  console.error('No withTenant blocks found at all — this check is not looking at anything.')
  process.exit(1)
}

if (violations.length > 0 && !LIST_MODE) {
  console.error(`\n${violations.length} use(s) of the module client inside a tenant block.`)
  console.error('Fix: use the block\'s `tx`, or pass it to whatever you are calling.')
  process.exit(1)
} else {
  console.log(
    violations.length === 0
      ? '  no escapes found.'
      : `  ${violations.length} finding(s) (list mode only).`
  )
}
