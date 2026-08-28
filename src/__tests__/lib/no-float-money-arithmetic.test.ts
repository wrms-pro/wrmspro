/**
 * No money value is added, subtracted or multiplied with a JS operator.
 *
 * Phase 1 claimed "every production call site of the float `calculateTotals` is
 * gone", which was true and much narrower than it sounded. A sweep for
 * arithmetic on money-shaped fields found 30 sites, and the ones that mattered
 * were in files Phase 1 had listed as converted -- the totals in those files had
 * been changed and individual expressions in them had not.
 *
 * The subtle shape, which appeared five times: sum a list with
 * `reduce((s, x) => s + x.total, 0)` and then wrap the result in
 * `Money.fromNumber(...)`. That reads as converted and is not. The error enters
 * at the reduce, and Money cannot recover precision that has already been lost.
 * Two of those sites sat directly beneath a comment promising the figure matched
 * what the server would store.
 *
 * So this gate exists to stop the count creeping back up. Everything still
 * listed is allowed, with the reason.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(process.cwd(), 'src')

/** Field names that hold, or directly become, money. */
const MONEY_FIELD =
  '(?:unitPrice|unitCost|sellPrice|totalAmount|subtotal|taxAmount|discountAmount|' +
  'discountValue|totalCost|totalRevenue|pricePerGallon|purchasePrice|amount|price|' +
  'cost|rate|total|balance|paid|due|markupPercent|taxRate)'

const PATTERNS = [
  new RegExp(String.raw`\b\w+\.${MONEY_FIELD}\s*[-+*/]\s*\w`, 'i'),
  new RegExp(String.raw`\b\w+\s*[-+*/]\s*\w+\.${MONEY_FIELD}\b`, 'i'),
]

/**
 * Expressions allowed to use plain arithmetic, each with why.
 *
 * Keyed on the expression rather than the file. A per-file allowlist would
 * blind this gate to the next float bug in `reportActions.ts` -- the file where
 * two of them have already been found -- which is exactly the file it most
 * needs to watch. Keying on the line means a new expression fails even in an
 * allowlisted file, and reformatting one fails closed and forces a look.
 */
const ALLOWED: Record<string, string> = {
  // Integer minor units. Stripe line amounts are whole cents, and summing
  // integers as doubles is exact below 2^53; the /100 happens once at the end.
  '.reduce((sum, line) => sum + line.amount, 0);': 'Stripe amounts are integer minor units',
  'unit_amount: Math.round(req.amount * 100),': 'conversion to integer minor units',
  'value: Math.round(req.amount * 100),': 'conversion to integer minor units',

  // Sort comparators. Only the sign is read, and a cent cannot change it.
  'return a.sellPrice - b.sellPrice': 'sort comparator',
  '.sort((a, b) => b.totalRevenue - a.totalRevenue)': 'sort comparator',
  '})).sort((a, b) => b.totalRevenue - a.totalRevenue);': 'sort comparator',

  // Averages and percentages for display. Dividing money by a count is not a
  // money value; it is a statistic, and it is rounded where it is rendered.
  'avgRevenue: d.jobCount > 0 ? d.totalRevenue / d.jobCount : 0,': 'average for display',
  'avgRevenue: data.jobCount > 0 ? data.totalRevenue / data.jobCount : 0,': 'average for display',
  '? (item.totalCost / vehicleData.summary.totalCost) * 100': 'share-of-total percentage',
  '? Math.round(((effective - part.unitCost) / part.unitCost) * 100)': 'margin percentage',

  // Not money at all.
  'const notInspected = counts.total - counts.inspected;': 'counts of inspection items',
  'if (e.lengthComputable) setUploadProgress(Math.round((e.loaded / e.total) * 100));':
    'upload progress in bytes',

  // Demo fixture, generated once and never invoiced.
  'const oilSubtotal = oilParts.reduce((sum, p) => sum + p.total, 0) + oilLaborTotal':
    'sample seed data',
}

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

function offenders(): string[] {
  const found = new Set<string>()
  for (const file of sourceFiles(SRC)) {
    for (const raw of readFileSync(file, 'utf8').split('\n')) {
      // Comments are stripped: the note explaining a fix names the expression it
      // replaced, and matching prose is how this gate would lie in both
      // directions.
      const line = raw.replace(/\/\/.*/, ' ').replace(/\/\*.*?\*\//g, ' ')
      if (/Money\.|\.add\(|\.subtract\(|\.multiply\(|\.divide\(/.test(line)) continue
      if (PATTERNS.some((pattern) => pattern.test(line))) found.add(raw.trim())
    }
  }
  return [...found].sort()
}

describe('float money arithmetic', () => {
  const found = offenders()

  it('found source to scan', () => {
    // Vacuity guard: a moved directory would otherwise report a clean sweep.
    expect(sourceFiles(SRC).length).toBeGreaterThan(500)
  })

  it('every site is either converted or documented', () => {
    const undocumented = found.filter((expression) => !(expression in ALLOWED))
    expect(
      undocumented,
      'Money arithmetic with a JS operator. Use Money -- and note that summing ' +
        'with reduce(+) and wrapping the result in Money.fromNumber afterwards ' +
        'does not count: the error enters at the reduce.'
    ).toEqual([])
  })

  it('the allowlist still describes the code', () => {
    const stale = Object.keys(ALLOWED).filter((expression) => !found.includes(expression))
    expect(
      stale,
      'ALLOWED names an expression that is no longer in the source. If it was ' +
        'fixed, delete the entry; if it was only reformatted, update it.'
    ).toEqual([])
  })
})
