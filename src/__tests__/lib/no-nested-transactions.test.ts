/**
 * A transaction client has no `$transaction`. Prisma does not nest.
 *
 * This one is nastier than it sounds, because **TypeScript does not catch it**.
 * `Prisma.TransactionClient` is structurally loose enough that `tx.$transaction`
 * typechecks, and the failure arrives at runtime as a TypeError on a line that
 * looks exactly like the working code above it.
 *
 * It has a specific way of appearing. Converting a file to `withTenant` renames
 * `db.` to `tx.` inside each action body, and an array batch --
 *
 *     await db.$transaction([db.a.deleteMany(...), db.b.delete(...)])
 *
 * -- is correct on the module-level client and impossible on a transaction one.
 * The rename turns working code into broken code silently. It happened three
 * times in one afternoon of conversions: once in `checklistActions`, twice in
 * `customFieldActions`. Only one of the three had a test covering it, and that
 * test failed with an assertion about sample data rather than anything naming
 * the real cause.
 *
 * The fix is never to re-nest. Inside `withTenant` the enclosing transaction
 * already provides the atomicity the batch was there for, so the statements
 * become plain sequential awaits.
 *
 * `db.$transaction` on the module-level client stays fine and is not flagged --
 * that is the ordinary form, used in 130-odd places.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(process.cwd(), 'src')

function sources(dir: string, out: Array<{ rel: string; source: string }> = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) {
      if (name !== '__tests__' && name !== 'node_modules') sources(full, out)
    } else if (name.endsWith('.ts') || name.endsWith('.tsx')) {
      out.push({
        rel: full
          .slice(ROOT.length + 1)
          .split(sep)
          .join('/'),
        source: readFileSync(full, 'utf8'),
      })
    }
  }
  return out
}

/**
 * `$transaction` reached through anything but the module-level client.
 *
 * Matches the transaction-client names this codebase actually binds -- `tx`
 * from `withTenant` and Prisma's own callback -- rather than every identifier,
 * so an unrelated `queue.$transaction` would not be mistaken for one.
 */
const NESTED = /\b(?:tx|trx|prismaTx)\s*\.\s*\$transaction\s*\(/

describe('no nested transactions', () => {
  const files = sources(ROOT)

  it('found the source tree', () => {
    // Vacuity guard: an empty list passes the check below without reading
    // anything, which is exactly the failure mode a scanner hides best.
    expect(files.length).toBeGreaterThan(500)
  })

  it('recognises a nested call when it sees one', () => {
    // The gate is a regex over source text, so it is worth proving the regex
    // matches the shape it exists for and leaves the ordinary form alone.
    expect(NESTED.test('await tx.$transaction([tx.a.deleteMany({})])')).toBe(true)
    expect(NESTED.test('await tx.$transaction(ops)')).toBe(true)
    expect(NESTED.test('await db.$transaction([db.a.deleteMany({})])')).toBe(false)
  })

  it('never calls $transaction on a transaction client', () => {
    const offenders = files.filter(({ source }) => NESTED.test(source)).map(({ rel }) => rel)

    expect(
      offenders,
      'A transaction client has no $transaction, and TypeScript will not tell you.\n' +
        'Inside withTenant the transaction already exists -- issue the statements\n' +
        'sequentially with plain awaits instead of batching them:\n\n' +
        offenders.map((f) => `  - ${f}`).join('\n')
    ).toEqual([])
  })
})
