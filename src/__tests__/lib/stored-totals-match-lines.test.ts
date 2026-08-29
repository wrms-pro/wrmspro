/**
 * Anything that writes invoice or quote line items re-totals afterwards.
 *
 * A stored `totalAmount` that disagrees with the parts and labour beneath it is
 * the "DRIFT" the reconciliation script exists to find, and the Float ->
 * Decimal migration would make it permanent. It is also what the customer is
 * charged.
 *
 * `createServiceRecord` and `updateServiceRecord` had exactly this: serviceSchema
 * accepts subtotal, taxAmount, discountAmount and totalAmount from the browser,
 * and both paths wrote them as sent. Phase 1 found and fixed the identical bug
 * on quotes and did not check the record that becomes the invoice.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { withoutComments } from '../helpers/strip-comments'

const SRC = join(process.cwd(), 'src')

const LINE_MODELS = ['servicePart', 'serviceLabor', 'quotePart', 'quoteLabor']
const WRITES = ['create', 'createMany', 'update', 'updateMany', 'delete', 'deleteMany', 'upsert']

const MUTATION = new RegExp(
  String.raw`\b(?:db|tx)\.(?:${LINE_MODELS.join('|')})\.(?:${WRITES.join('|')})\s*\(`
)

/**
 * Files that write line items and correctly do not re-total, with the reason.
 *
 * "It seemed fine" is not a reason. Each of these has a specific one, and a
 * stale entry fails the suite.
 */
const NO_RETOTAL_NEEDED: Record<string, string> = {
  'app/api/protected/backup/import/route.ts':
    'A restore writes the totals recorded in the backup. Recomputing would ' +
    'silently change historical invoices during a restore, which is the ' +
    'opposite of restoring.',
  'app/api/protected/backup/import-invoice-ninja/route.ts':
    'As backup/import: an import carries the totals the other system recorded.',
  'features/inspections/Actions/inspectionActions.ts':
    'Creates labour lines at hours: 0, total: 0 to get a job on the board ' +
    'immediately, so the lines and the zeroed totals already agree. The ' +
    'workshop prices it as it works, through the editor, which does re-total.',
  'features/tire-hotel/Lib/addTireLine.ts':
    'A helper that adds one line inside a caller-owned transaction. Its two ' +
    'callers in tireJobActions re-total once after adding all of them, which ' +
    'is the right place for it.',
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

const mutators = sourceFiles(SRC)
  .map((full) => ({
    rel: full
      .slice(SRC.length + 1)
      .split(sep)
      .join('/'),
    // Comments stripped: a note mentioning retotalServiceRecord would satisfy
    // the presence check for a file that never calls it.
    source: withoutComments(readFileSync(full, 'utf8')),
  }))
  .filter(({ source }) => MUTATION.test(source))

describe('stored totals are derived from stored lines', () => {
  it('found the files that write line items', () => {
    // Vacuity guard: a model rename would otherwise empty this and pass.
    expect(mutators.length).toBeGreaterThanOrEqual(8)
  })

  it('every one re-totals, or says why it does not', () => {
    const undocumented = mutators
      .filter(({ source }) => !/retotal(?:ServiceRecord|Quote)\s*\(/.test(source))
      .map(({ rel }) => rel)
      .filter((rel) => !(rel in NO_RETOTAL_NEEDED))

    expect(
      undocumented,
      'This file writes invoice or quote line items without recomputing the ' +
        'stored totals, so the record can disagree with its own lines. Call ' +
        'retotalServiceRecord / retotalQuote inside the same transaction, or ' +
        'document why it is unnecessary.'
    ).toEqual([])
  })

  it('the exceptions still write line items', () => {
    const stale = Object.keys(NO_RETOTAL_NEEDED).filter(
      (rel) => !mutators.some((m) => m.rel === rel)
    )
    expect(stale, 'NO_RETOTAL_NEEDED names a file that no longer writes line items').toEqual([])
  })

  it('the exceptions have not quietly started re-totalling', () => {
    // If one has, the entry is misleading and should go.
    const nowRetotals = Object.keys(NO_RETOTAL_NEEDED).filter((rel) =>
      /retotal(?:ServiceRecord|Quote)\s*\(/.test(mutators.find((m) => m.rel === rel)?.source ?? '')
    )
    expect(nowRetotals, 'this file re-totals now; delete its exception').toEqual([])
  })
})

describe('the two paths that had the bug', () => {
  it.each([
    ['features/vehicles/Actions/serviceActions.ts', 2],
    ['features/quotes/Actions/quoteActions.ts', 2],
  ])('%s re-totals on both create and update', (rel, expected) => {
    const source = readFileSync(join(SRC, rel.split('/').join(sep)), 'utf8')
    const calls = source.match(/retotal(?:ServiceRecord|Quote)\(/g) ?? []
    expect(calls.length, `${rel} should re-total in create and in update`).toBeGreaterThanOrEqual(
      expected
    )
  })
})
