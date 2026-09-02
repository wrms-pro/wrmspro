import type { Prisma } from '@/generated/prisma/client'
import { db } from '@/lib/db'
import { Money } from '@/lib/money'
import { columnFromMoney, moneyFromColumn } from '@/lib/money-prisma'
import { calculateDiscountAmountExact, calculateStoredTotalsExact } from '@/lib/tax'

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
    select: { discountType: true, discountValue: true, taxRate: true, taxInclusive: true },
  })
  if (!record) return

  const [parts, labor] = await Promise.all([
    tx.servicePart.findMany({ where: { serviceRecordId }, select: { total: true } }),
    tx.serviceLabor.findMany({ where: { serviceRecordId }, select: { total: true } }),
  ])

  const subtotal = Money.sum([...parts, ...labor].map((line) => moneyFromColumn(line.total)))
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

  const data = {
    subtotal: columnFromMoney(stored.subtotal),
    discountAmount: columnFromMoney(stored.discountAmount),
    taxAmount: columnFromMoney(stored.taxAmount),
    totalAmount: columnFromMoney(stored.totalAmount),
  }

  await tx.serviceRecord.update({
    where: { id: serviceRecordId },
    data,
  })

  // Phase 3: Also sync the totals to the Invoice, if one exists
  const invoice = await tx.invoice.findUnique({
    where: { serviceRecordId },
    select: { id: true },
  })

  if (invoice) {
    await tx.invoice.update({
      where: { id: invoice.id },
      data: {
        ...data,
        taxRate: record.taxRate,
        taxInclusive: record.taxInclusive,
        discountType: record.discountType,
        discountValue: record.discountValue,
      },
    })
  }
}
