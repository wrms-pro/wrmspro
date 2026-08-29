/**
 * Production code uses the exact totalling functions, not the float ones.
 *
 * `lib/tax.ts` exports three generations of the same calculation:
 *
 *   calculateTotals            the original, in floats
 *   calculateTotalsExact       Money, carrying full scale-4 precision
 *   calculateStoredTotalsExact Money, resolved to 2 dp with the total derived
 *                              from the already-rounded components
 *
 * The last is the one to store, and ADR-010 explains why the middle one is not:
 * a tax of exactly 5.005 kept at scale 4 still renders "5.00", because the
 * double nearest 5.005 sits just below it. Keeping the extra digits only moves
 * the rounding to the display layer, which is where the bug lived. Deriving the
 * total from rounded components is also what makes
 * `subtotal - discount + tax == total` hold exactly on a printed invoice.
 *
 * The float versions are still exported on purpose: `reconcile-money.ts`
 * computes both and reports where they disagree, which is the whole point of
 * the pre-migration audit. They are also the obvious names to reach for, which
 * is why this exists.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(process.cwd(), 'src')

/** Files allowed to reference the float implementations. */
const ALLOWED = new Set([
  'lib/tax.ts', // where they are defined
  'lib/money-prisma.ts', // names them in a comment about the boundary
])

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (entry === '__tests__' || entry === 'generated') continue
      sourceFiles(full, out)
    } else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
      out.push(full)
    }
  }
  return out
}

const files = sourceFiles(SRC).map((full) => ({
  rel: full
    .slice(SRC.length + 1)
    .split(sep)
    .join('/'),
  source: readFileSync(full, 'utf8'),
}))

describe('totalling function choice', () => {
  it('found the source', () => {
    expect(files.length).toBeGreaterThan(500)
  })

  it.each([
    ['calculateTotals', /\bcalculateTotals\s*\(/],
    ['calculateDiscountAmount', /\bcalculateDiscountAmount\s*\(/],
  ])('no production code calls the float %s', (name, pattern) => {
    const callers = files
      .filter(({ rel }) => !ALLOWED.has(rel))
      .filter(({ source }) => pattern.test(source))
      .map(({ rel }) => rel)

    expect(
      callers,
      `${name} is the float implementation, kept only so reconcile-money can ` +
        'compare against it. Use calculateStoredTotalsExact.'
    ).toEqual([])
  })

  it('no production code stores totals from the scale-4 variant', () => {
    // Not wrong, just not what gets persisted -- see the note above.
    const callers = files
      .filter(({ rel }) => !ALLOWED.has(rel))
      .filter(({ source }) => /\bcalculateTotalsExact\s*\(/.test(source))
      .map(({ rel }) => rel)

    expect(callers, 'store calculateStoredTotalsExact, not calculateTotalsExact').toEqual([])
  })

  it('the float versions are still there for the audit script', () => {
    // If these ever go, reconcile-money cannot answer "would the exact rules
    // print a different number?", which gates the migration.
    const script = readFileSync(join(process.cwd(), 'scripts', 'reconcile-money.ts'), 'utf8')
    expect(script).toMatch(/\bcalculateTotals\b/)
    expect(script).toMatch(/\bcalculateTotalsExact\b/)
    const tax = readFileSync(join(SRC, 'lib', 'tax.ts'), 'utf8')
    expect(tax).toMatch(/export function calculateTotals\b/)
    expect(tax).toMatch(/export function calculateTotalsExact\b/)
  })
})
