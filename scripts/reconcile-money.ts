/**
 * Money reconciliation audit -- READ ONLY.
 *
 * Run this before and after the Float -> Decimal migration. It never writes.
 *
 *   npm run reconcile:money              # audit, human-readable
 *   npm run reconcile:money -- --json    # machine-readable, for CI artefacts
 *   npm run reconcile:money -- --limit 50  # cap rows listed per category
 *
 * It answers three separate questions that are easy to conflate:
 *
 *   1. DRIFT -- does each record's stored total still match a recomputation
 *      from its own line items, using today's float rules? Non-zero drift is
 *      pre-existing data damage: a stored total that no longer agrees with the
 *      lines beneath it, usually because a line changed without a re-total.
 *      This has nothing to do with the migration and must be triaged first,
 *      because the migration would otherwise bake it in permanently.
 *
 *   2. DIVERGENCE -- for records that are internally consistent, would the
 *      exact rules print a different number at 2 dp than the float rules do?
 *      This is the migration's blast radius. Expect roughly 1% of values to
 *      move by exactly one cent, always upward, where the true value lands on
 *      a half-cent that float rounds down (see tax-exactness.test.ts).
 *
 *   3. UNSTORED TOTALS -- which records have no stored total at all? The share
 *      page the customer reads then falls back to the total recomputed from
 *      the lines, while both PDF builders fall back to `cost`, so one invoice
 *      can carry two different figures. Reported but not gating: the migration
 *      neither causes this nor makes it worse.
 *
 * Exit code is 0 when the only findings are expected one-cent divergences, and
 * 1 when there is drift or any divergence larger than a cent -- either of which
 * means do not migrate yet.
 *
 * ## Reading the columns twice, on purpose
 *
 * Every stored figure is read two ways here. The float path takes it through
 * `Number()` because it exists to reproduce what the old double arithmetic
 * produced, and reproducing that requires the same precision. The exact path
 * reads the same column through `moneyFromColumn`. Anywhere else in the
 * codebase a `Number(column)` is a defect; here it is half the measurement.
 *
 * DIVERGENCE is a pre-migration instrument. Once the columns are DECIMAL and
 * the float implementations in `lib/tax.ts` are deleted, there is no second
 * set of rules to compare against and only DRIFT still answers a question.
 */
// Reuses the application's configured client rather than opening a second one,
// so the script cannot drift from the app's pool and adapter settings.
import { db } from '../src/lib/db'
import { Money } from '../src/lib/money'
import { type DecimalLike, moneyFromColumn } from '../src/lib/money-prisma'
import {
  calculateDiscountAmount,
  calculateDiscountAmountExact,
  calculateTotals,
  calculateTotalsExact,
} from '../src/lib/tax'

/** Tolerance for calling a stored float "equal" to a recomputed float. */
const FLOAT_EPSILON = 0.005

type Finding = {
  kind: 'drift' | 'divergence' | 'unstored-total'
  entity: 'ServiceRecord' | 'Quote'
  id: string
  organizationId: string | null
  reference: string
  field: string
  stored?: string
  float: string
  exact: string
  deltaCents: number
}

type Totals = {
  subtotal: number
  discountAmount: number
  taxAmount: number
  totalAmount: number
}

function recomputeFloat(args: {
  lineTotal: number
  discountType: string | null
  discountValue: number
  taxRate: number
  taxInclusive: boolean
}): Totals {
  const subtotal = args.lineTotal
  const discountAmount = calculateDiscountAmount({
    subtotal,
    discountType: args.discountType,
    discountValue: args.discountValue,
  })
  const { taxAmount, totalAmount } = calculateTotals({
    subtotal,
    discountAmount,
    taxRate: args.taxRate,
    taxInclusive: args.taxInclusive,
  })
  return { subtotal, discountAmount, taxAmount, totalAmount }
}

function recomputeExact(args: {
  lineTotals: Array<DecimalLike | number>
  discountType: string | null
  discountValue: DecimalLike | number
  taxRate: DecimalLike | number
  taxInclusive: boolean
}) {
  // Summed as Money rather than as a float, so the subtotal is the exact sum
  // of its lines rather than whatever the accumulated float happened to be.
  const subtotal = Money.sum(args.lineTotals.map((t) => moneyFromColumn(t)))
  const discountAmount = calculateDiscountAmountExact({
    subtotal,
    discountType: args.discountType,
    discountValue: moneyFromColumn(args.discountValue),
  })
  const { taxAmount, totalAmount } = calculateTotalsExact({
    subtotal,
    discountAmount,
    taxRate: args.taxRate,
    taxInclusive: args.taxInclusive,
  })
  return { subtotal, discountAmount, taxAmount, totalAmount }
}

function cents(a: string, b: string): number {
  return Math.round(Math.abs(Number(a) - Number(b)) * 100)
}

async function auditServiceRecords(findings: Finding[]) {
  const records = await db.serviceRecord.findMany({
    select: {
      id: true,
      organizationId: true,
      invoiceNumber: true,
      title: true,
      subtotal: true,
      discountType: true,
      discountValue: true,
      discountAmount: true,
      taxRate: true,
      taxInclusive: true,
      taxAmount: true,
      totalAmount: true,
      cost: true,
      partItems: { select: { total: true } },
      laborItems: { select: { total: true } },
    },
  })

  for (const r of records) {
    const lineTotals = [...r.partItems.map((p) => p.total), ...r.laborItems.map((l) => l.total)]
    const floatLineSum = lineTotals.reduce((a, b) => a + Number(b), 0)

    const f = recomputeFloat({
      lineTotal: floatLineSum,
      discountType: r.discountType,
      discountValue: Number(r.discountValue),
      taxRate: Number(r.taxRate),
      taxInclusive: r.taxInclusive,
    })
    const e = recomputeExact({
      lineTotals,
      discountType: r.discountType,
      discountValue: r.discountValue,
      taxRate: r.taxRate,
      taxInclusive: r.taxInclusive,
    })

    const reference = r.invoiceNumber || r.title || r.id
    const base = { entity: 'ServiceRecord' as const, id: r.id, organizationId: r.organizationId, reference }

    // 1. Stored vs recomputed-float: pre-existing damage.
    const storedChecks: Array<[string, number, number]> = [
      ['subtotal', Number(r.subtotal), f.subtotal],
      ['discountAmount', Number(r.discountAmount), f.discountAmount],
      ['taxAmount', Number(r.taxAmount), f.taxAmount],
      ['totalAmount', Number(r.totalAmount), f.totalAmount],
    ]
    for (const [field, stored, recomputed] of storedChecks) {
      if (Math.abs(stored - recomputed) > FLOAT_EPSILON) {
        findings.push({
          ...base,
          kind: 'drift',
          field,
          stored: stored.toFixed(2),
          float: recomputed.toFixed(2),
          exact: '-',
          deltaCents: Math.round(Math.abs(stored - recomputed) * 100),
        })
      }
    }

    // 2. Float vs exact at the precision the customer sees.
    const exactChecks: Array<[string, number, Money]> = [
      ['subtotal', f.subtotal, e.subtotal],
      ['discountAmount', f.discountAmount, e.discountAmount],
      ['taxAmount', f.taxAmount, e.taxAmount],
      ['totalAmount', f.totalAmount, e.totalAmount],
    ]
    for (const [field, floatValue, exactValue] of exactChecks) {
      const fs = floatValue.toFixed(2)
      const es = exactValue.toString(2)
      if (fs !== es) {
        findings.push({ ...base, kind: 'divergence', field, float: fs, exact: es, deltaCents: cents(fs, es) })
      }
    }

    // 3. Records the two invoice renderers disagree about. With no stored
    //    total, the share page the customer reads falls back to the total
    //    recomputed from the lines, while both PDF builders fall back to
    //    `cost` -- so the same invoice can carry two different figures. Not a
    //    migration hazard, which is why it does not gate the exit code, but
    //    somebody is being shown the wrong number today.
    if (Number(r.totalAmount) <= 0 && lineTotals.length > 0) {
      const onThePdf = Number(r.cost)
      const onThePage = e.totalAmount.toNumber()
      if (Math.abs(onThePdf - onThePage) > FLOAT_EPSILON) {
        findings.push({
          ...base,
          kind: 'unstored-total',
          field: 'totalAmount',
          stored: Number(r.totalAmount).toFixed(2),
          float: onThePdf.toFixed(2),
          exact: e.totalAmount.toString(2),
          deltaCents: Math.round(Math.abs(onThePdf - onThePage) * 100),
        })
      }
    }
  }
  return records.length
}

async function auditQuotes(findings: Finding[]) {
  const quotes = await db.quote.findMany({
    select: {
      id: true,
      organizationId: true,
      quoteNumber: true,
      title: true,
      subtotal: true,
      discountType: true,
      discountValue: true,
      discountAmount: true,
      taxRate: true,
      taxInclusive: true,
      taxAmount: true,
      totalAmount: true,
      // `excluded` lines are optional extras and are left out of the subtotal;
      // see useQuoteFormState.
      partItems: { select: { total: true, excluded: true } },
      laborItems: { select: { total: true, excluded: true } },
    },
  })

  for (const q of quotes) {
    const lineTotals = [
      ...q.partItems.filter((p) => !p.excluded).map((p) => p.total),
      ...q.laborItems.filter((l) => !l.excluded).map((l) => l.total),
    ]
    const floatLineSum = lineTotals.reduce((a, b) => a + Number(b), 0)

    const f = recomputeFloat({
      lineTotal: floatLineSum,
      discountType: q.discountType,
      discountValue: Number(q.discountValue),
      taxRate: Number(q.taxRate),
      taxInclusive: q.taxInclusive,
    })
    const e = recomputeExact({
      lineTotals,
      discountType: q.discountType,
      discountValue: q.discountValue,
      taxRate: q.taxRate,
      taxInclusive: q.taxInclusive,
    })

    const reference = q.quoteNumber || q.title || q.id
    const base = { entity: 'Quote' as const, id: q.id, organizationId: q.organizationId, reference }

    for (const [field, stored, recomputed] of [
      ['subtotal', Number(q.subtotal), f.subtotal],
      ['taxAmount', Number(q.taxAmount), f.taxAmount],
      ['totalAmount', Number(q.totalAmount), f.totalAmount],
    ] as Array<[string, number, number]>) {
      if (Math.abs(stored - recomputed) > FLOAT_EPSILON) {
        findings.push({
          ...base,
          kind: 'drift',
          field,
          stored: stored.toFixed(2),
          float: recomputed.toFixed(2),
          exact: '-',
          deltaCents: Math.round(Math.abs(stored - recomputed) * 100),
        })
      }
    }

    for (const [field, floatValue, exactValue] of [
      ['subtotal', f.subtotal, e.subtotal],
      ['taxAmount', f.taxAmount, e.taxAmount],
      ['totalAmount', f.totalAmount, e.totalAmount],
    ] as Array<[string, number, Money]>) {
      const fs = floatValue.toFixed(2)
      const es = exactValue.toString(2)
      if (fs !== es) {
        findings.push({ ...base, kind: 'divergence', field, float: fs, exact: es, deltaCents: cents(fs, es) })
      }
    }
  }
  return quotes.length
}

async function main() {
  const args = process.argv.slice(2)
  const asJson = args.includes('--json')
  const limitFlag = args.indexOf('--limit')
  const limit = limitFlag >= 0 ? Number(args[limitFlag + 1]) || 25 : 25

  const findings: Finding[] = []
  const serviceRecordCount = await auditServiceRecords(findings)
  const quoteCount = await auditQuotes(findings)

  const drift = findings.filter((f) => f.kind === 'drift')
  const unstored = findings.filter((f) => f.kind === 'unstored-total')
  const divergence = findings.filter((f) => f.kind === 'divergence')
  const oversized = divergence.filter((f) => f.deltaCents > 1)

  const summary = {
    serviceRecordsAudited: serviceRecordCount,
    quotesAudited: quoteCount,
    drift: drift.length,
    divergence: divergence.length,
    divergenceOverOneCent: oversized.length,
    unstoredTotals: unstored.length,
    safeToMigrate: drift.length === 0 && oversized.length === 0,
  }

  if (asJson) {
    // biome-ignore lint/suspicious/noConsole: this script's output is its product
    console.warn(JSON.stringify({ summary, findings }, null, 2))
  } else {
    const out: string[] = []
    out.push('')
    out.push('Money reconciliation audit (read-only)')
    out.push('======================================')
    out.push(`  service records audited : ${serviceRecordCount}`)
    out.push(`  quotes audited          : ${quoteCount}`)
    out.push('')
    out.push(`  DRIFT (stored vs its own lines, today's rules) : ${drift.length}`)
    out.push(`  DIVERGENCE (float vs exact at 2 dp)            : ${divergence.length}`)
    out.push(`     of which larger than one cent              : ${oversized.length}`)
    out.push(`  UNSTORED TOTALS (PDF and share page disagree)  : ${unstored.length}`)
    out.push('')

    if (drift.length > 0) {
      out.push(`  Pre-existing drift -- triage before migrating (showing ${Math.min(limit, drift.length)}):`)
      for (const d of drift.slice(0, limit)) {
        out.push(
          `    ${d.entity} ${d.reference} [${d.field}] stored ${d.stored} but lines give ${d.float} (${d.deltaCents}c)`
        )
      }
      out.push('')
    }

    if (unstored.length > 0) {
      out.push(`  No stored total, so the PDF and the share page print different figures:`)
      for (const d of unstored.slice(0, limit)) {
        out.push(`    ${d.entity} ${d.reference} PDF shows ${d.float} (cost), share page shows ${d.exact} (lines)`)
      }
      out.push('  Re-save each record to persist its total, or backfill from the lines.')
      out.push('')
    }

    if (oversized.length > 0) {
      out.push(`  Divergence larger than a cent -- investigate, do not migrate:`)
      for (const d of oversized.slice(0, limit)) {
        out.push(`    ${d.entity} ${d.reference} [${d.field}] float ${d.float} vs exact ${d.exact}`)
      }
      out.push('')
    }

    if (divergence.length > 0 && oversized.length === 0) {
      out.push(`  One-cent divergences are expected (~1%). Sample:`)
      for (const d of divergence.slice(0, Math.min(limit, 10))) {
        out.push(`    ${d.entity} ${d.reference} [${d.field}] float ${d.float} -> exact ${d.exact}`)
      }
      out.push('')
    }

    out.push(summary.safeToMigrate ? '  RESULT: safe to migrate.' : '  RESULT: NOT safe to migrate yet.')
    out.push('')
    // biome-ignore lint/suspicious/noConsole: this script's output is its product
    console.warn(out.join('\n'))
  }

  await db.$disconnect()
  process.exit(summary.safeToMigrate ? 0 : 1)
}

main().catch(async (error) => {
  // biome-ignore lint/suspicious/noConsole: surfacing failure is the point
  console.error('[reconcile-money] failed:', error)
  await db.$disconnect()
  process.exit(2)
})
