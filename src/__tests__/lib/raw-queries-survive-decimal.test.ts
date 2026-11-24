/**
 * A raw query over a money column must not claim the result is a `number`.
 *
 * Prisma types `$queryRaw<T>` from the generic the author wrote. It never
 * consults the column, so the generic is an assertion, not a check. While the
 * money columns are `double precision` that assertion happens to be true. The
 * moment `prisma/manual/float-to-decimal.sql` converts them to `numeric`, pg
 * returns a Decimal object and every one of those generics becomes a lie that
 * `tsc` cannot see.
 *
 * ## Why this is worth a gate rather than a comment
 *
 * Decimal's `valueOf()` returns a **string**, so the failure is silent and
 * direction-dependent:
 *
 *     a + b                 -> "93421.6286501.5"   string concatenation
 *     Number.isFinite(a)    -> false               a validation guard rejects it
 *     a <= b   (both Decimal) -> lexicographic     "5" <= "10" is false
 *     a > 100  (one number)   -> numeric           this one is fine
 *     Number(a)             -> correct             the escape hatch
 *
 * Found by rehearsing the migration against a restored copy: `isLow()` in the
 * low-stock cron compares `quantity <= threshold` where, after conversion, both
 * sides are Decimals.
 *
 * It is wrong in both directions, which is worth stating because the first
 * example that comes to mind only shows one of them. Measured across stock and
 * reorder values from 0 to 60: **16% of genuinely low parts are missed** (5 in
 * stock, reorder at 10 -- '5' <= '10' is false) and **17% of healthy parts
 * raise a false alarm** (10 in stock, reorder at 4 -- '10' <= '4' is true).
 *
 * Run against the seeded database after conversion, the real numbers were 8
 * false alarms and 0 missed, because only one part there is genuinely low. A
 * dataset with more low stock would have shown the other direction, which is
 * the one nobody notices until the shelf is empty.
 *
 * The rule here is deliberately blunt: any raw query naming a converted column
 * while declaring some field `number` has to be looked at by a person. Four of
 * the five sites that existed when this was written were already safe because
 * they convert with `Number()` at the boundary; they are listed below with that
 * reason, so the list records a decision rather than an exemption.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(process.cwd(), 'src')
const GENERATOR = join(process.cwd(), 'scripts', 'generate-money-migration.ts')

/**
 * Raw queries that name a converted column and still declare a `number`,
 * reviewed and found safe. The value is why.
 */
const REVIEWED: Record<string, string> = {
  'features/billing/Actions/billingActions.ts':
    'Both summaries read the aggregate through Number() before any arithmetic ' +
    '-- see totalRevenue/totalPaid and effectiveTotal/paidAmount. Number() is ' +
    'the identity on a double and reads the value out of a Decimal, so both ' +
    'shapes are handled.',
  'features/inventory/Lib/reconcileStock.ts':
    'Both RETURNING values are wrapped -- Number(updated[0].quantity) and ' +
    'Number(updated[0].delta) -- before they reach the stock ledger.',
}

/** Kinds the migration converts. MEASUREMENT columns stay `Float` and are fine. */
const CONVERTED_KINDS = ['CURRENCY', 'RATE', 'DUAL', 'QUANTITY']

function convertedColumns(): { names: Set<string>; entries: number } {
  const source = readFileSync(GENERATOR, 'utf8')
  const entry = /'[A-Za-z]+\.([A-Za-z]+)':\s*'(CURRENCY|RATE|DUAL|QUANTITY|MEASUREMENT)'/g
  const names = new Set<string>()
  let entries = 0
  for (const match of source.matchAll(entry)) {
    if (!CONVERTED_KINDS.includes(match[2])) continue
    entries++
    // Far fewer distinct names than columns: `total` alone appears on
    // service_parts, service_labor, quote_parts and quote_labor. Matching by
    // name is deliberately loose -- a raw query naming `"total"` is worth a
    // look whichever table it came from.
    names.add(match[1])
  }
  return { names, entries }
}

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
 * Every raw call site, with the text before its template (which holds the
 * generic) and the SQL inside it.
 *
 * `parsed` is reported separately from `found` on purpose. The first version of
 * this scan matched only a directly tagged template and so skipped
 * `$queryRaw<T>(Prisma.sql`...`)`, which is where the billing summary lives --
 * it reported a clean sweep while missing 40% of the sites.
 */
function rawCalls() {
  const CALL = /\$(?:queryRaw|executeRaw)(?:Unsafe)?\b/g
  const calls: Array<{ rel: string; generic: string; body: string }> = []
  let found = 0

  for (const { rel, source } of sources(ROOT)) {
    CALL.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = CALL.exec(source)) !== null) {
      found++
      const window = source.slice(match.index, match.index + 4000)
      const open = window.indexOf('`')
      if (open === -1) continue
      const close = window.indexOf('`', open + 1)
      if (close === -1) continue
      calls.push({ rel, generic: window.slice(0, open), body: window.slice(open + 1, close) })
    }
  }
  return { calls, found }
}

const { names: COLUMNS, entries: CONVERTED_ENTRIES } = convertedColumns()
const { calls, found } = rawCalls()

/**
 * Prisma's Decimal, reduced to the one property that matters here: `valueOf()`
 * returns a string. Everything below follows from that and nothing else, so a
 * stand-in is honest and keeps this test free of a database.
 */
function decimalLike(value: string) {
  return { valueOf: () => value, toString: () => value } as unknown as number
}

describe('why the boundary conversion is not optional', () => {
  it('compares two decimals as text, not as numbers', () => {
    const quantity = decimalLike('5')
    const reorderPoint = decimalLike('10')

    // What isLow() asks. Both operands are objects, so JS takes valueOf() from
    // each and compares the resulting strings: '5' <= '10' is false because '5'
    // sorts after '1'. A part at 5 with a reorder point of 10 stops being low.
    expect(quantity <= reorderPoint, 'string comparison, not numeric').toBe(false)
    expect(Number(quantity) <= Number(reorderPoint)).toBe(true)
  })

  it('still compares correctly against a plain number', () => {
    // Why this survived review: with one number operand JS converts both to
    // numbers, so the SQL-side filter and any threshold literal behave. Only
    // decimal-to-decimal is affected, which is why the failure is partial and
    // easy to miss.
    expect(decimalLike('5') <= 10).toBe(true)
  })

  it('concatenates on addition and fails a finiteness check', () => {
    const a = decimalLike('93421.62')
    const b = decimalLike('86501.5')

    expect((a as unknown as string) + (b as unknown as string)).toBe('93421.6286501.5')
    expect(Number.isFinite(a), 'a validation guard would reject valid money').toBe(false)
    expect(Number(a) + Number(b)).toBeCloseTo(179923.12, 2)
  })
})

describe('raw queries over money columns', () => {
  it('found the classification and the call sites', () => {
    // Without these the comparison below is between two empty sets, which
    // reports perfect agreement while checking nothing.
    // 52 columns share 25 distinct names, so both are asserted: the entry
    // count catches the classification block being renamed or moved, the name
    // count catches the capture group drifting.
    expect(CONVERTED_ENTRIES, 'no converted columns parsed').toBeGreaterThan(45)
    expect(COLUMNS.size, 'no distinct column names parsed').toBeGreaterThan(20)
    expect(found, 'no raw call sites found').toBeGreaterThan(20)
  })

  it('parsed every call site it found', () => {
    expect(
      calls.length,
      `${found - calls.length} raw call sites could not be parsed; a scan that ` +
        'silently skips sites reads exactly like a clean result'
    ).toBe(found)
  })

  it('declares no converted column as a number outside the reviewed list', () => {
    const offenders = calls
      .filter((call) => {
        if (!/:\s*number/.test(call.generic)) return false
        return [...COLUMNS].some((column) => call.body.includes(`"${column}"`))
      })
      .map((call) => call.rel)
      .filter((rel) => !(rel in REVIEWED))

    expect(
      [...new Set(offenders)],
      'These read a column the money migration converts to numeric, and type ' +
        'the result `number`. After conversion pg returns a Decimal, whose ' +
        'valueOf() is a string: `a + b` concatenates and `a <= b` compares ' +
        'lexicographically. Convert with Number() at the boundary, then add ' +
        `the file to REVIEWED saying so:\n${[...new Set(offenders)].join('\n')}`
    ).toEqual([])
  })

  it('keeps the reviewed list honest', () => {
    // An entry that no longer matches anything is stale, and a stale list stops
    // describing the codebase it claims to document.
    const flagged = new Set(
      calls
        .filter(
          (call) =>
            /:\s*number/.test(call.generic) &&
            [...COLUMNS].some((column) => call.body.includes(`"${column}"`))
        )
        .map((call) => call.rel)
    )
    const stale = Object.keys(REVIEWED).filter((rel) => !flagged.has(rel))
    expect(stale, `no longer applies, remove: ${stale.join(', ')}`).toEqual([])
  })
})
