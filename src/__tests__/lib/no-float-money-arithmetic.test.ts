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
import { withoutComments } from '../helpers/strip-comments'

const SRC = join(process.cwd(), 'src')

/** Field names that hold, or directly become, money. */
const MONEY_FIELD =
  '(?:unitPrice|unitCost|sellPrice|totalAmount|subtotal|taxAmount|discountAmount|' +
  'discountValue|totalCost|totalRevenue|pricePerGallon|purchasePrice|amount|price|' +
  'cost|rate|total|balance|paid|due|markupPercent|taxRate)'

/**
 * `[\w\]]+` rather than `\w+` before the dot, so an indexed access counts.
 * `monthly[month].revenue - x` is the same defect as `record.revenue - x`, and
 * `\b\w+\.` cannot see it: the character before the dot is a bracket.
 *
 * The third pattern is compound assignment, which the first two cannot express
 * -- `+=` is an operator followed by `=`, not by an operand. That blind spot is
 * how `totalCollected += paid` sat in the revenue report for a release while
 * this gate reported the file clean.
 *
 * Verified as a superset before landing: over the whole tree the broadened set
 * matches every line the narrow one did, and nothing further today.
 */
const PATTERNS = [
  new RegExp(String.raw`[\w\]]+\.${MONEY_FIELD}\s*[-+*/]\s*\w`, 'i'),
  new RegExp(String.raw`\b\w+\s*[-+*/]\s*[\w\]]+\.${MONEY_FIELD}\b`, 'i'),
  new RegExp(String.raw`[-+*]=\s*[^;\n]*[\w\]]+\.${MONEY_FIELD}\b`, 'i'),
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

  // The tire sort comparators used to be exempted here. They are not any
  // more: now that sellPrice is a Decimal column they read it through
  // `Number()` explicitly, which the patterns above do not flag. An exemption
  // that excuses nothing is worse than none -- it reads as a known weak spot.
  '.sort((a, b) => b.totalRevenue - a.totalRevenue)': 'sort comparator',

  // Whole-dollar plan prices on the pricing cards. PLAN_DATA holds 85, 115,
  // 150 and 250, and the extra-user count comes from a slider, so this is
  // integer arithmetic -- exact below 2^53 and never a fraction of a cent.
  // Wrapping it in Money would look careful and change nothing.
  'const totalMonthly = p.price + extraPrice;':
    'whole-dollar plan prices and an integer seat count',

  // Not a money value at all: the admin revenue chart invents five of its
  // six months from the current total (see the `*= 1.2` mock growth rate
  // just below it) and rounds each for display. Only the current month is
  // real. Worth fixing, but as fabricated data on an admin dashboard -- not
  // as float precision.
  'let baseRev = Math.max(1000, stats.totalRevenue * 0.4);':
    'seed for synthetic chart data, not a money value',

  // Averages and percentages for display. Dividing money by a count is not a
  // money value; it is a statistic, and it is rounded where it is rendered.
  '? (item.totalCost / vehicleData.summary.totalCost) * 100': 'share-of-total percentage',
  '? Math.round(((effective - part.unitCost) / part.unitCost) * 100)': 'margin percentage',

  // Not money at all.
  'const notInspected = counts.total - counts.inspected;': 'counts of inspection items',
  'if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))':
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
    // Stripped whole-file rather than line by line: the note explaining a fix
    // names the expression it replaced, and matching prose is how this gate
    // would lie in both directions. Line-by-line also truncated any line
    // holding a URL at its `//`, hiding whatever came after.
    const contents = readFileSync(file, 'utf8')
    const original = contents.split('\n')
    for (const [index, line] of withoutComments(contents).split('\n').entries()) {
      const raw = original[index] ?? line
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

  it('fires on float money arithmetic and not on Money', () => {
    // The vacuity guard above only catches the detector finding *nothing*. It
    // says nothing about a detector that still finds plenty while having
    // stopped matching the shape it exists for -- which is how three other
    // gates in this repository under-reported: check:tenancy read a `select`
    // as a filter, check:queries read a joined `id` as a bound, and the
    // cron-lease gate stopped seeing a call the formatter had wrapped. Each
    // returned a plausible number and each was wrong.
    //
    // So: prove it fires, prove it does not fire on the fix, and prove the
    // Money escape hatch is what makes the difference.
    const fires = (line: string) =>
      !/Money\.|\.add\(|\.subtract\(|\.multiply\(|\.divide\(/.test(line) &&
      PATTERNS.some((pattern) => pattern.test(line))

    expect(fires('const total = line.unitPrice * qty'), 'multiply').toBe(true)
    expect(fires('sum += item.totalAmount'), 'compound add').toBe(true)
    expect(fires('const net = subtotal - record.discountAmount'), 'subtract').toBe(true)
    expect(fires('const each = parts[0].unitCost / 2'), 'indexed access').toBe(true)

    expect(fires('const total = Money.fromNumber(line.unitPrice).multiply(qty)'), 'Money').toBe(
      false
    )
    expect(fires('const label = `${record.totalAmount} due`'), 'interpolation only').toBe(false)
    // `.total` IS a money field name here -- ServicePart.total is a column --
    // so `counts.total` fires, and the allowlist above carries an entry saying
    // so. The pattern deliberately errs towards catching; the exemption is
    // where the judgement lives. A field genuinely outside the list does not
    // fire:
    expect(fires('const n = counts.items - counts.done'), 'not a money field').toBe(false)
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
