import type { Prisma } from '@prisma/client'
import { db } from '@/lib/db'
import { Money } from '@/lib/money'
import { columnFromMoney, moneyFromColumn } from '@/lib/money-prisma'
import { calculateDiscountAmountExact, calculateStoredTotalsExact } from '@/lib/tax'
import { calculateShopFee, readShopFeeConfig } from '@/features/invoices/Lib/shopFee'

/**
 * Re-totals a service record from its line items.
 *
 * The invoice screen keeps this in step while someone is editing. Anything
 * that adds a line from outside has to do the same, or the record shows a
 * total that does not match what is printed on it.
 *
 * Uses the shared totalling and discount rules rather than its own arithmetic,
 * so a storage line, a prep line and a parts line cannot disagree about what
 * inclusive tax means.
 *
 * Arithmetic is exact (see ADR-010). Two consequences worth knowing:
 *
 *   - Line totals are summed with Money rather than with Prisma's `_sum`.
 *     The columns are still `double precision`, so aggregating in the database
 *     sums them as floats; pulling the line totals back and summing them
 *     exactly is the only way to get a subtotal that equals its own lines
 *     while the schema is mid-migration. Job line counts are small, so the
 *     extra rows are cheap.
 *   - Where the true value lands on a half-cent, the stored total can now
 *     differ by one cent from what the float path produced. That is the
 *     accepted rounding policy, not a regression.
 */
export async function retotalServiceRecord(
  serviceRecordId: string,
  organizationId: string,
  tx: Prisma.TransactionClient | typeof db = db
): Promise<void> {
  // Scoped here rather than trusting the caller. This is a shared helper that
  // writes money by id, so it has to be safe on its own terms -- a future
  // caller passing an id it has not checked must not be able to re-total
  // another workshop's invoice.
  const record = await tx.serviceRecord.findFirst({
    where: { id: serviceRecordId, organizationId },
    select: {
      discountType: true,
      discountValue: true,
      taxRate: true,
      taxInclusive: true,
      // For the Invoice row this creates when there is not one yet. See below.
      customerId: true,
      invoiceNumber: true,
      invoiceDate: true,
      invoiceDueDate: true,
      manuallyPaid: true,
    },
  })
  if (!record) return

  const [parts, labor, rawFeeSettingRows] = await Promise.all([
    tx.servicePart.findMany({ where: { serviceRecordId }, select: { total: true } }),
    tx.serviceLabor.findMany({ where: { serviceRecordId }, select: { total: true } }),
    typeof tx.appSetting?.findMany === 'function'
      ? tx.appSetting.findMany({
          where: {
            organizationId,
            key: {
              in: [
                'invoice.shopFeeEnabled',
                'invoice.shopFeeName',
                'invoice.shopFeeAppliesTo',
                'invoice.shopFeePercent',
                'invoice.shopFeeCap',
              ],
            },
          },
          select: { key: true, value: true },
        })
      : Promise.resolve([]),
  ])

  const feeSettingRows = Array.isArray(rawFeeSettingRows) ? rawFeeSettingRows : []
  const settingsMap: Record<string, string> = {}
  for (const row of feeSettingRows) settingsMap[row.key] = row.value
  const shopFeeConfig = readShopFeeConfig(settingsMap)
  const partsSubtotal = Money.sum(parts.map((line) => moneyFromColumn(line.total)))
  const laborSubtotal = Money.sum(labor.map((line) => moneyFromColumn(line.total)))
  const shopFee = calculateShopFee({
    partsSubtotal,
    laborSubtotal,
    config: shopFeeConfig,
    documentType: 'invoice',
  })

  const subtotal = partsSubtotal.add(laborSubtotal).add(shopFee.amount)
  const discountAmount = calculateDiscountAmountExact({
    subtotal,
    discountType: record.discountType,
    discountValue: moneyFromColumn(record.discountValue ?? 0),
  })

  const stored = calculateStoredTotalsExact({
    subtotal,
    discountAmount,
    taxRate: record.taxRate,
    taxInclusive: record.taxInclusive,
  })

  const data: {
    subtotal: ReturnType<typeof columnFromMoney>
    discountAmount: ReturnType<typeof columnFromMoney>
    taxAmount: ReturnType<typeof columnFromMoney>
    totalAmount: ReturnType<typeof columnFromMoney>
    shopFeeAmount?: ReturnType<typeof columnFromMoney>
    shopFeeName?: string | null
  } = {
    subtotal: columnFromMoney(stored.subtotal),
    discountAmount: columnFromMoney(stored.discountAmount),
    taxAmount: columnFromMoney(stored.taxAmount),
    totalAmount: columnFromMoney(stored.totalAmount),
  }
  if (shopFee.amount.isPositive()) {
    data.shopFeeAmount = columnFromMoney(shopFee.amount)
    data.shopFeeName = shopFee.name
  }

  await tx.serviceRecord.update({
    where: { id: serviceRecordId },
    data,
  })

  // Keep the Invoice row in step -- and create it when there is not one.
  //
  // ## Why this is an upsert and not an update
  //
  // The Invoice split created the table and moved the *readers* over: the
  // customer's share page and the checkout route both look the invoice up by
  // token and `notFound()` without one. What it never added was anything that
  // *writes* a row. `scripts/migrate-invoices.ts` backfills records that
  // existed when it is run, by hand, once — and nothing has created one since.
  //
  // So every service record raised after the split had no invoice, which meant
  // sharing one with a customer produced a link that 404s, and the void
  // control never appeared because the list has no invoice id to offer it for.
  // A customer-facing flow, broken silently, behind a feature flag nobody set.
  //
  // Here rather than at the two create paths because this is the function that
  // already owns keeping the two in step, and it runs on create *and* on every
  // edit — so a record that predates the split gets its invoice the next time
  // anyone touches it, without a second backfill.
  const shared = {
    subtotal: data.subtotal,
    discountAmount: data.discountAmount,
    taxAmount: data.taxAmount,
    totalAmount: data.totalAmount,
    taxRate: record.taxRate,
    taxInclusive: record.taxInclusive,
    discountType: record.discountType,
    discountValue: record.discountValue,
  }

  await tx.invoice.upsert({
    where: { serviceRecordId },
    update: shared,
    create: {
      ...shared,
      serviceRecordId,
      organizationId,
      customerId: record.customerId,
      // Null on a job not yet numbered, which the unique index permits any
      // number of. Copied rather than generated: the number belongs to the
      // service record until the cutover finishes, and issuing a second one
      // here would put two different numbers on one job.
      invoiceNumber: record.invoiceNumber,
      invoiceDate: record.invoiceDate,
      invoiceDueDate: record.invoiceDueDate,
      manuallyPaid: record.manuallyPaid,
      // `status` takes the schema default of 'draft'. Deliberately not derived
      // from the service record's status: the two vocabularies are different
      // (`completed` is not `paid`), and guessing a lifecycle state is how an
      // invoice ends up unvoidable because it sits in a state no transition
      // leaves -- which is what the backfill script does with 'sent'.
    },
  })
}
