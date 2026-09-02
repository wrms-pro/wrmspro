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
        rel: full.slice(ROOT.length + 1).split('\\').join('/'),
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

const offenders: string[] = []
const indirect: string[] = []
let blockCount = 0

for (const { rel, source } of sources(ROOT)) {
  if (!source.includes('withTenant')) continue
  for (const block of tenantBlocks(source)) {
    blockCount++
    if (bareDbOnPoliciedModel(block)) offenders.push(rel)

    for (const helper of DEFAULTS_TO_DB) {
      // Called, and the argument list has no `tx` in it. Deliberately crude:
      // any mention of tx in the call counts as passing it, which errs towards
      // silence rather than towards crying wolf on a correct call site.
      const call = new RegExp(`\\b${helper}\\s*\\(([^)]*)\\)`, 'g')
      for (const [, args] of block.matchAll(call)) {
        if (!/\btx\b/.test(args)) indirect.push(`${rel} — ${helper}(…) without tx`)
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
