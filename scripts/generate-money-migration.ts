/**
 * Generate the Float -> Decimal migration, and say why each column is or is not
 * included.
 *
 *   npm run money:migration            # print the SQL
 *   npm run money:migration -- --check # verify every Float column is classified
 *
 * The Phase 0 audit said "59 money columns". That was the count of `Float`
 * fields in the schema, and it was wrong as a statement about money: seven of
 * them are physical measurements -- tread depth, tyre pressure, inspection
 * min/max readings -- where a float is the right type and always was. Converting
 * those would be churn with no correctness argument behind it.
 *
 * The remaining 52 all take part in arithmetic that ends in a price, so all of
 * them move. That includes three kinds that are not themselves amounts:
 *
 *   RATE       a percentage that multiplies an amount. 7.1% is not representable
 *              in binary floating point, so the error enters at the multiply
 *              whether or not the rate itself looks tidy.
 *   DUAL       `discountValue` is a percentage or an amount depending on
 *              `discountType`, so it has to be exact under both readings.
 *   QUANTITY   hours, litres, part counts. `2.3 hours * 95.00` is money the
 *              moment it is multiplied, and a fractional quantity carries the
 *              same representation error an amount does.
 *
 * Nothing here runs against a database. It emits SQL for review; applying it is
 * step 4 of the sequence in ADR-010, and steps 1 and 2 -- audit production, then
 * rehearse a restore -- come first and have not been done.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const SCHEMA = join(process.cwd(), 'prisma', 'schema.prisma')

/** Why a Float column is being converted, or why it is being left alone. */
type Kind = 'CURRENCY' | 'RATE' | 'DUAL' | 'QUANTITY' | 'MEASUREMENT'

const CONVERT: Kind[] = ['CURRENCY', 'RATE', 'DUAL', 'QUANTITY']

/**
 * Every Float column in the schema, keyed `Model.field`.
 *
 * Exhaustive on purpose: `--check` fails when the schema grows a Float this
 * list does not mention, so a new money column cannot be added without someone
 * deciding which of these it is.
 */
const CLASSIFICATION: Record<string, Kind> = {
  // --- amounts ---
  'Vehicle.purchasePrice': 'CURRENCY',
  'ServiceRecord.cost': 'CURRENCY',
  'ServiceRecord.subtotal': 'CURRENCY',
  'ServiceRecord.taxAmount': 'CURRENCY',
  'ServiceRecord.totalAmount': 'CURRENCY',
  'ServiceRecord.discountAmount': 'CURRENCY',
  'FuelLog.pricePerGallon': 'CURRENCY',
  'FuelLog.totalCost': 'CURRENCY',
  'Payment.amount': 'CURRENCY',
  'ServicePart.unitPrice': 'CURRENCY',
  'ServicePart.total': 'CURRENCY',
  'ServicePart.unitCost': 'CURRENCY',
  'ServiceLabor.rate': 'CURRENCY',
  'ServiceLabor.total': 'CURRENCY',
  'LaborPresetItem.rate': 'CURRENCY',
  'LaborPresetPart.unitPrice': 'CURRENCY',
  'InventoryPart.unitCost': 'CURRENCY',
  'InventoryPart.sellPrice': 'CURRENCY',
  'Quote.subtotal': 'CURRENCY',
  'Quote.taxAmount': 'CURRENCY',
  'Quote.discountAmount': 'CURRENCY',
  'Quote.totalAmount': 'CURRENCY',
  'QuotePart.unitCost': 'CURRENCY',
  'QuotePart.unitPrice': 'CURRENCY',
  'QuotePart.total': 'CURRENCY',
  'QuoteLabor.rate': 'CURRENCY',
  'QuoteLabor.total': 'CURRENCY',
  'SubscriptionPlan.price': 'CURRENCY',
  'RecurringInvoice.cost': 'CURRENCY',
  'RecurringPart.unitPrice': 'CURRENCY',
  'RecurringLabor.rate': 'CURRENCY',

  // --- percentages that multiply an amount ---
  'ServiceRecord.taxRate': 'RATE',
  'ServicePart.markupPercent': 'RATE',
  'Quote.taxRate': 'RATE',
  'QuotePart.markupPercent': 'RATE',
  'RecurringInvoice.taxRate': 'RATE',

  // --- percentage or amount, depending on discountType ---
  'ServiceRecord.discountValue': 'DUAL',
  'Quote.discountValue': 'DUAL',
  'Invoice.discountValue': 'DUAL',
  'ServiceRecord.shopFeeAmount': 'CURRENCY',
  'Quote.shopFeeAmount': 'CURRENCY',

  // --- Invoice money columns (already Decimal; listed so the registry stays complete) ---
  'Invoice.subtotal': 'CURRENCY',
  'Invoice.taxAmount': 'CURRENCY',
  'Invoice.totalAmount': 'CURRENCY',
  'Invoice.discountAmount': 'CURRENCY',
  'Invoice.taxRate': 'RATE',

  // --- Purchase order money columns (already Decimal; listed so the registry stays complete) ---
  'PurchaseOrder.subtotal': 'CURRENCY',
  'PurchaseOrder.taxAmount': 'CURRENCY',
  'PurchaseOrder.totalAmount': 'CURRENCY',
  'PurchaseOrderLine.unitCost': 'CURRENCY',
  'PurchaseOrderLine.lineTotal': 'CURRENCY',

  // --- Price lists (already Decimal; listed so the registry stays complete) ---
  //
  // An agreed price is currency: it is what the customer is charged. The
  // labour rate is currency too -- a rate per hour is still an amount of
  // money, unlike a tax rate, which is a proportion.
  'PriceListItem.unitPrice': 'CURRENCY',
  'PriceList.laborRate': 'CURRENCY',
  // A percentage off, which is a proportion and not an amount.
  'PriceList.partsDiscountPercent': 'RATE',

  // --- counts and durations that multiply into a price ---
  'ServiceRecord.laborHours': 'QUANTITY',
  'ServicePart.quantity': 'QUANTITY',
  'ServiceLabor.hours': 'QUANTITY',
  'LaborPresetItem.hours': 'QUANTITY',
  'LaborPresetPart.quantity': 'QUANTITY',
  'QuotePart.quantity': 'QUANTITY',
  'QuoteLabor.hours': 'QUANTITY',
  'RecurringPart.quantity': 'QUANTITY',
  'RecurringLabor.hours': 'QUANTITY',
  'PurchaseOrderLine.quantity': 'QUANTITY',
  // How much of the line has arrived. Not money, but it multiplies into stock
  // value on receipt and is fractional for anything sold by weight or volume.
  'PurchaseOrderLine.receivedQty': 'QUANTITY',
  'InventoryPart.quantity': 'QUANTITY',
  'InventoryPart.minQuantity': 'QUANTITY',
  'StockMovement.delta': 'QUANTITY',
  'StockMovement.quantityAfter': 'QUANTITY',
  'FuelLog.gallons': 'QUANTITY',

  // --- physical readings; a float is the correct type ---
  'InspectionTemplateItem.minValue': 'MEASUREMENT',
  'InspectionTemplateItem.maxValue': 'MEASUREMENT',
  'InspectionItem.minValue': 'MEASUREMENT',
  'InspectionItem.maxValue': 'MEASUREMENT',
  'InspectionItem.measuredValue': 'MEASUREMENT',
  'TireMeasurement.treadDepthMm': 'MEASUREMENT',
  'TireMeasurement.pressureBar': 'MEASUREMENT',
  'ConditionMark.x': 'MEASUREMENT',
  'ConditionMark.y': 'MEASUREMENT',
}

type Column = {
  model: string
  field: string
  table: string
  column: string
  nullable: boolean
  kind: Kind | undefined
}

/** Diagnostics. stderr, so they do not land in a redirected .sql file. */
function report(line = ''): void {
  // biome-ignore lint/suspicious/noConsole: this script's output is its product
  console.warn(line)
}

/** The SQL itself. stdout, so `npm run money:migration > file.sql` works. */
function emit(text: string): void {
  process.stdout.write(text)
}

/** Read the Float columns out of the schema, with their mapped SQL names. */
function floatColumns(): Column[] {
  const schema = readFileSync(SCHEMA, 'utf8')
  const found: Column[] = []

  for (const [, model, body] of schema.matchAll(/^model (\w+) \{(.*?)^\}/gms)) {
    const table = body.match(/@@map\("([^"]+)"\)/)?.[1] ?? model
    for (const line of body.split('\n')) {
      const match = line.match(/^\s*(\w+)\s+(?:Float|Decimal)(\?)?\s*(.*)$/)
      if (!match) continue
      const [, field, optional, rest] = match
      found.push({
        model,
        field,
        table,
        column: rest.match(/@map\("([^"]+)"\)/)?.[1] ?? field,
        nullable: Boolean(optional),
        kind: CLASSIFICATION[`${model}.${field}`],
      })
    }
  }
  return found
}

function sql(columns: Column[]): string {
  const converting = columns.filter((c) => c.kind && CONVERT.includes(c.kind))
  const byTable = new Map<string, Column[]>()
  for (const column of converting) {
    byTable.set(column.table, [...(byTable.get(column.table) ?? []), column])
  }

  const lines = [
    '-- Float -> DECIMAL(19,4) for every column that takes part in pricing.',
    '--',
    '-- GENERATED by scripts/generate-money-migration.ts. Do not hand-edit:',
    '-- regenerate, so the SQL and the classification cannot disagree.',
    '--',
    '-- NOT IN prisma/migrations ON PURPOSE. Applying this is step 4 of the',
    '-- sequence in ADR-010, and steps 1 and 2 come first:',
    '--',
    '--   1. Run `npm run reconcile:money` against production and triage any',
    '--      DRIFT. Migrating a stored total that already disagrees with its own',
    '--      line items makes that disagreement permanent.',
    '--   2. Take a backup and rehearse the restore. Not documented -- executed.',
    '--   3. Update schema.prisma to Decimal @db.Decimal(19,4) for these columns',
    '--      and work through the resulting type errors. This is the large part:',
    '--      Prisma returns Decimal, not number.',
    '--   4. Apply this, in one transaction, in a maintenance window.',
    '--   5. Re-run the audit. The changed rows must match the pre-migration',
    '--      prediction exactly -- ~1% of values, each exactly one cent higher.',
    '--',
    '-- Scale 4, not 2: unit prices are genuinely sub-cent (oil priced per',
    '-- millilitre) and four supported currencies are 3 dp (BHD, JOD, KWD, OMR).',
    '--',
    `-- ${converting.length} columns across ${byTable.size} tables.`,
    '',
    'BEGIN;',
    '',
  ]

  for (const table of [...byTable.keys()].sort()) {
    const cols = byTable.get(table) ?? []
    lines.push(`-- ${table}`)
    lines.push(`ALTER TABLE "${table}"`)
    const alters = cols.map(
      (c) =>
        `    ALTER COLUMN "${c.column}" TYPE DECIMAL(19,4) USING "${c.column}"::numeric(19,4)`
    )
    lines.push(`${alters.join(',\n')};`)
    lines.push('')
  }

  lines.push('COMMIT;')
  lines.push('')
  return lines.join('\n')
}

function main(): void {
  const columns = floatColumns()
  const unclassified = columns.filter((c) => !c.kind)
  const check = process.argv.includes('--check')

  if (unclassified.length > 0) {
    report('Float columns with no classification:')
    for (const c of unclassified) report(`  ${c.model}.${c.field}`)
    report('')
    report('Add each to CLASSIFICATION in this script. A new Float column has to')
    report('be decided on, not defaulted: is it an amount, a rate, a quantity')
    report('that multiplies into one, or a physical measurement?')
    process.exit(1)
  }

  const stale = Object.keys(CLASSIFICATION).filter(
    (key) => !columns.some((c) => `${c.model}.${c.field}` === key)
  )
  if (stale.length > 0) {
    report('CLASSIFICATION names columns that are no longer Float in the schema:')
    for (const key of stale) report(`  ${key}`)
    report('')
    report('Remove them, or the list stops describing the schema.')
    process.exit(1)
  }

  if (check) {
    const counts = new Map<Kind, number>()
    for (const c of columns) counts.set(c.kind as Kind, (counts.get(c.kind as Kind) ?? 0) + 1)
    report(`${columns.length} Float columns, all classified:`)
    for (const kind of ['CURRENCY', 'RATE', 'DUAL', 'QUANTITY', 'MEASUREMENT'] as Kind[]) {
      const n = counts.get(kind) ?? 0
      report(`  ${kind.padEnd(12)} ${String(n).padStart(3)}  ${CONVERT.includes(kind) ? 'convert' : 'leave as Float'}`)
    }
    report('')
    report(`${columns.filter((c) => c.kind && CONVERT.includes(c.kind)).length} columns to convert.`)
    return
  }

  emit(sql(columns))
}

main()
