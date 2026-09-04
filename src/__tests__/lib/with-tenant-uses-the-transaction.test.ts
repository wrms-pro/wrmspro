/**
 * Inside `withTenant`, every query goes through the transaction client.
 *
 * `withTenant` declares the tenant to Postgres with a transaction-scoped
 * setting, so the row-level security policies can compare against it. A query
 * that reaches for the module-level `db` inside that block runs on a different
 * connection, outside the transaction, where the setting was never made.
 *
 * Today that is invisible: the policies are not enabled, so the query returns
 * the same rows either way. The moment they are, it returns nothing — and
 * "nothing" from a read is an empty page, not an error. Nobody would get a
 * stack trace pointing at the line.
 *
 * This is the mistake the pattern invites, because `db` is already imported in
 * every one of these files and `tx` is the newcomer.
 *
 * Only models the policies actually cover are flagged. `users` is global -- one
 * account can belong to several workshops -- so it has no organizationId, no
 * policy, and nothing for a transaction-scoped setting to do. Reading it on the
 * module-level client inside a tenant block is correct, and an earlier version
 * of this gate called it a defect.
 *
 * ## The indirect version, which is worse
 *
 * A helper can reach for `db` on the caller's behalf. `nextCustomerNumber` takes
 * `client: Client = db`, so calling it inside a withTenant block without passing
 * `tx` runs its query outside the transaction -- and the call site looks
 * perfectly clean while doing it. Found on the first file anyone tried to
 * convert, which is why it is checked here rather than trusted to review.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(process.cwd(), 'src')

function sources(dir: string, out: Array<{ rel: string; source: string }> = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) {
      if (name === '__tests__' || name === 'generated') continue
      sources(full, out)
    } else if (/\.tsx?$/.test(name)) {
      out.push({
        rel: full
          .slice(ROOT.length + 1)
          .split('\\')
          .join('/'),
        source: readFileSync(full, 'utf8'),
      })
    }
  }
  return out
}

/**
 * The body of each `withTenant(...)` call, found by matching braces.
 *
 * A regex cannot find the end of a block, and stopping at the first `})` would
 * cut the body short at the first nested object literal — under-reading it
 * exactly where the nested writes live.
 */
function tenantBlocks(source: string): string[] {
  const blocks: string[] = []
  const start = /withTenant\s*\(/g
  let match: RegExpExecArray | null

  while ((match = start.exec(source)) !== null) {
    let depth = 0
    let index = match.index + match[0].length - 1
    for (; index < source.length; index++) {
      const char = source[index]
      if (char === '(') depth++
      else if (char === ')') {
        depth--
        if (depth === 0) break
      }
    }
    if (depth === 0) blocks.push(source.slice(match.index, index + 1))
  }
  return blocks
}

/**
 * Prisma model accessors whose table carries a row-level security policy.
 *
 * `db.user` inside a tenant block is fine; `db.customer` is not. The
 * difference is whether a policy exists for the table, so the list is read
 * from the policy file and the schema's `@@map` rather than written down.
 */
function policiedAccessors(): Set<string> {
  const policies = readFileSync(
    join(process.cwd(), 'prisma', 'manual', 'row-level-security.sql'),
    'utf8'
  )
  const covered = new Set(
    Array.from(policies.matchAll(/ALTER TABLE "(\w+)" ENABLE ROW LEVEL SECURITY/g), (m) => m[1])
  )

  const schema = readFileSync(join(process.cwd(), 'prisma', 'schema.prisma'), 'utf8')
  const accessors = new Set<string>()
  for (const [, model, body] of schema.matchAll(/^model (\w+) \{(.*?)^\}/gms)) {
    const table = body.match(/@@map\("([^"]+)"\)/)?.[1] ?? model
    if (covered.has(table)) accessors.add(model[0].toLowerCase() + model.slice(1))
  }
  return accessors
}

const POLICIED = policiedAccessors()

/** `db.model.op(` where the model is one the policies cover. */
function bareDbOnPoliciedModel(block: string): boolean {
  for (const [, accessor] of block.matchAll(/\bdb\s*\.\s*([a-z]\w*)\s*\.\s*\w+\s*\(/g)) {
    if (POLICIED.has(accessor)) return true
  }
  return false
}

/**
 * Helpers that fall back to the module-level `db` when no client is passed.
 *
 * Read from the source rather than listed, so a new one is covered the day it
 * is written. The shape is a parameter defaulting to `db` — the only way a
 * helper can silently run outside its caller's transaction.
 */
function helpersDefaultingToDb(): string[] {
  const names: string[] = []
  for (const { source } of sources(ROOT)) {
    if (!/\w+\s*:\s*\w+\s*=\s*db\b/.test(source)) continue
    for (const [, name] of source.matchAll(
      /export\s+(?:async\s+)?function\s+(\w+)\s*\([^)]*\w+\s*:\s*\w+\s*=\s*db\b/gs
    )) {
      names.push(name)
    }
  }
  return [...new Set(names)]
}

const DEFAULTS_TO_DB = helpersDefaultingToDb()

/** The parameter list starting at the `(` at `open`, and where it ends. */
function parameterList(source: string, open: number): { text: string; end: number } {
  let depth = 0
  for (let i = open; i < source.length; i++) {
    if (source[i] === '(') depth++
    else if (source[i] === ')') {
      depth--
      if (depth === 0) return { text: source.slice(open + 1, i), end: i }
    }
  }
  return { text: '', end: open }
}

/**
 * Does this function take its client as a parameter?
 *
 * `armFeatureHints(db: Db, …)` names its parameter `db`, so every `db.` in its
 * body is the argument it was handed and not the module import at all. Without
 * this the detector reads the shadowed name and reports a helper that is
 * already doing the right thing — which it did, on the first run.
 */
function takesAClient(params: string): boolean {
  return /\b(?:db|tx|client|prisma)\s*[:,)]/.test(params) || /TransactionClient/.test(params)
}

/**
 * The body of the function whose parameter list opens at `open`.
 *
 * Skips the parameter list and any return-type annotation, then matches braces
 * from the `{` that follows.
 */
function functionBody(source: string, open: number): string {
  const { end } = parameterList(source, open)
  const brace = source.indexOf('{', end)
  if (brace === -1) return ''
  let depth = 0
  for (let i = brace; i < source.length; i++) {
    if (source[i] === '{') depth++
    else if (source[i] === '}') {
      depth--
      if (depth === 0) return source.slice(brace, i + 1)
    }
  }
  return ''
}

/**
 * Helpers that query on `db` and give the caller no way to say otherwise.
 *
 * The check above only sees helpers with a `client = db` parameter — the shape
 * that *can* be called correctly, and is simply being called wrongly. A helper
 * with no client parameter at all is worse: inside a withTenant block it runs
 * outside the transaction and the call site cannot fix it without changing the
 * helper.
 *
 * `issueInvoiceNumber` was exactly this. It read the highest invoice number
 * with a raw query on `db`, and a converted action called it from inside a
 * tenant block — code that looks right at the call site while reading the
 * counter on another connection. Nothing flagged it, because a helper with no
 * client parameter was invisible to the detector above. It was found by reading
 * the file, which is not a method.
 *
 * Raw queries count. Half of `document-numbers.ts` is `$queryRaw`, and a
 * detector that only understood model accessors would have missed it twice.
 */
function helpersReachingForDb(): string[] {
  const names: string[] = []
  for (const { source } of sources(ROOT)) {
    for (const match of source.matchAll(/export\s+(?:async\s+)?function\s+(\w+)\s*\(/g)) {
      const name = match[1]
      if (DEFAULTS_TO_DB.includes(name)) continue
      const open = match.index + match[0].length - 1
      if (takesAClient(parameterList(source, open).text)) continue
      const body = functionBody(source, open)
      if (!body) continue
      const raw = /\bdb\s*\.\s*\$(?:queryRaw|executeRaw)/.test(body)
      if (raw || bareDbOnPoliciedModel(body)) names.push(name)
    }
  }
  return [...new Set(names)]
}

const REACHES_FOR_DB = helpersReachingForDb()

/**
 * A nested `withTenant` that passes options, which are then never read.
 *
 * withTenant is reentrant on purpose: called inside an existing tenant block it
 * joins that transaction and returns, so a helper is correct whether or not its
 * caller remembered. The cost is that the inner call's third argument -- its
 * timeout and maxWait -- is silently dropped, because no transaction is being
 * opened for it to configure.
 *
 * That matters where it is easiest to miss. `applyTaxRateToExisting` runs bulk
 * retotals under `{ maxWait: 10_000, timeout: 120_000 }`, chosen because a few
 * hundred records do not finish inside Prisma's 5s default. Wrapping the action
 * body put those calls inside an outer transaction on the 15s default, and the
 * 120 seconds stopped applying -- with no error, and no symptom until a large
 * workshop's bulk update times out halfway through.
 *
 * The fix is to put the options on the outermost call, which is the one that
 * actually opens the transaction.
 */
function nestedCallPassesOptions(block: string): boolean {
  // Skip this block's own `withTenant(`; look only at the calls inside it.
  const inner = block.slice(block.indexOf('(') + 1)
  for (const match of inner.matchAll(/\bwithTenant\s*\(/g)) {
    let depth = 0
    let commas = 0
    for (let i = match.index + match[0].length - 1; i < inner.length; i++) {
      const char = inner[i]
      if (char === '(' || char === '{' || char === '[') depth++
      else if (char === ')' || char === '}' || char === ']') {
        depth--
        if (depth === 0) break
      } else if (char === ',' && depth === 1) commas++
    }
    // organizationId, work — two arguments, one comma. A third means options.
    if (commas >= 2) return true
  }
  return false
}

const offenders: string[] = []
const ignoredOptions: string[] = []
const indirect: string[] = []
const clientless: string[] = []
let blockCount = 0

for (const { rel, source } of sources(ROOT)) {
  if (!source.includes('withTenant')) continue
  for (const block of tenantBlocks(source)) {
    blockCount++
    if (bareDbOnPoliciedModel(block)) offenders.push(rel)
    if (nestedCallPassesOptions(block)) ignoredOptions.push(rel)

    for (const helper of DEFAULTS_TO_DB) {
      // Called, and the argument list has no `tx` in it. Deliberately crude:
      // any mention of tx in the call counts as passing it, which errs towards
      // silence rather than towards crying wolf on a correct call site.
      const call = new RegExp(`\\b${helper}\\s*\\(([^)]*)\\)`, 'g')
      for (const [, args] of block.matchAll(call)) {
        if (!/\btx\b/.test(args)) indirect.push(`${rel} — ${helper}(…) without tx`)
      }
    }

    for (const helper of REACHES_FOR_DB) {
      // No client parameter to pass, so any call from inside a tenant block is
      // a finding. The fix is on the helper, not here.
      if (new RegExp(`\\b${helper}\\s*\\(`).test(block)) {
        clientless.push(`${rel} — ${helper}() queries on db and takes no client`)
      }
    }
  }
}

describe('withTenant blocks', () => {
  it('knows which models the policies cover', () => {
    // Vacuity guard: an empty set would make the check below pass against
    // every file, including one reading customers on the wrong client.
    expect(POLICIED.size, 'no policied models resolved').toBeGreaterThan(30)
    expect(POLICIED.has('customer'), 'customers are policied').toBe(true)
    expect(POLICIED.has('user'), 'users are global and must not be').toBe(false)
  })

  it('found some to check', () => {
    // Vacuity guard. Adoption is partial, so this is a floor rather than a
    // count: if it ever reads zero, the scan has stopped finding blocks and
    // every assertion below passes against nothing.
    expect(blockCount, 'no withTenant blocks parsed').toBeGreaterThan(0)
  })

  it('found the helpers that fall back to db', () => {
    // Vacuity guard on the indirect check: if this list empties because the
    // pattern changed, the assertion below silently stops looking.
    expect(
      DEFAULTS_TO_DB.length,
      'no helpers with a client parameter defaulting to db were found; the ' +
        'detector has probably stopped matching rather than the codebase ' +
        'having stopped doing it'
    ).toBeGreaterThan(0)
  })

  it('recognises a nested call that passes options', () => {
    // Proving the arg counter, since a miscount here silently disables the
    // check below rather than failing it.
    const outer = (inner: string) => `withTenant(orgId, async (tx) => { ${inner} })`
    expect(nestedCallPassesOptions(outer('await withTenant(orgId, work, OPTS)'))).toBe(true)
    expect(nestedCallPassesOptions(outer('await withTenant(orgId, work)'))).toBe(false)
    // A comma inside the work argument is not a third argument.
    expect(nestedCallPassesOptions(outer('await withTenant(orgId, async (tx) => f(a, b))'))).toBe(
      false
    )
  })

  it('never passes options to a withTenant that will not open a transaction', () => {
    const unique = [...new Set(ignoredOptions)]
    expect(
      unique,
      'withTenant is reentrant: inside an existing tenant block it joins that\n' +
        'transaction and never reads these options, so a longer timeout set here\n' +
        'is silently the enclosing one instead. Move them to the outermost call:\n\n' +
        unique.map((f) => `  - ${f}`).join('\n')
    ).toEqual([])
  })

  it('found the helpers that reach for db with no client parameter', () => {
    // Vacuity guard, same reasoning as the one above: an empty list would make
    // the assertion below pass without looking at anything.
    expect(
      REACHES_FOR_DB.length,
      'no db-reaching helpers found at all; the detector has probably stopped ' +
        'matching rather than the codebase having stopped writing them'
    ).toBeGreaterThan(0)
  })

  it('never call a helper that queries on db and cannot be told otherwise', () => {
    const unique = [...new Set(clientless)]
    expect(
      unique,
      'These helpers run their queries on the module-level client and offer no\n' +
        'parameter to override it, so calling them inside a withTenant block\n' +
        'reads outside the transaction. Give the helper an optional client the\n' +
        'way document-numbers.ts does, then pass tx:\n\n' +
        unique.map((f) => `  - ${f}`).join('\n')
    ).toEqual([])
  })

  it('never call a db-defaulting helper without passing the transaction', () => {
    const unique = [...new Set(indirect)]
    expect(
      unique,
      'These helpers use the module-level `db` when no client is passed, so ' +
        'inside a withTenant block their query runs outside the transaction ' +
        'and the tenant was never declared for it. The call site looks clean, ' +
        `which is what makes it worth a gate. Pass \`tx\`:\n${unique.join('\n')}`
    ).toEqual([])
  })

  it('never use the module-level db inside the transaction', () => {
    const unique = [...new Set(offenders)]
    expect(
      unique,
      'A query on `db` inside a withTenant block runs outside the transaction, ' +
        'so the tenant was never declared for it. With policies enabled it ' +
        'returns nothing, and an empty read is a blank page rather than an ' +
        `error. Use the \`tx\` the block hands you:\n${unique.join('\n')}`
    ).toEqual([])
  })
})
