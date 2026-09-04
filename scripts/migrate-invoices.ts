/**
 * One-shot data migration: create an Invoice row for every ServiceRecord that
 * does not already have one.
 *
 * Safe to re-run: it skips records that already have an invoice via the
 * one-to-one back-relation. Run AFTER the `invoices` table is created by
 * a Prisma migration. DO NOT run against production without first reading
 * ADR-010 and completing steps 1-2 (audit + backup).
 *
 *   npx tsx scripts/migrate-invoices.ts
 */
import 'dotenv/config'
import { db as prisma } from '../src/lib/db'

async function main() {
  console.log('Starting invoice migration...')
  const serviceRecords = await prisma.serviceRecord.findMany({
    where: {
      // Only migrate records that don't already have an Invoice
      invoice: null,
    },
    include: {
      payments: { select: { id: true } },
    },
  })

  console.log(`Found ${serviceRecords.length} service records without invoices.`)

  let created = 0
  let failed = 0

  for (const sr of serviceRecords) {
    try {
      await prisma.invoice.create({
        data: {
          serviceRecordId: sr.id,
          organizationId: sr.organizationId,
          customerId: sr.customerId,
          invoiceNumber: sr.invoiceNumber ?? undefined,
          status: sr.status === 'invoiced' || sr.status === 'paid' ? 'sent' : 'draft',
          subtotal: sr.subtotal,
          taxRate: sr.taxRate,
          taxAmount: sr.taxAmount,
          taxInclusive: sr.taxInclusive,
          totalAmount: sr.totalAmount,
          invoiceDate: sr.invoiceDate ?? undefined,
          invoiceDueDate: sr.invoiceDueDate ?? undefined,
          discountType: sr.discountType ?? undefined,
          discountValue: sr.discountValue,
          discountAmount: sr.discountAmount,
          manuallyPaid: sr.manuallyPaid,
          // publicToken: unique — skip here; share links continue to work via
          // the ServiceRecord.publicToken until the UI is migrated.
          viewCount: sr.viewCount,
          lastViewedAt: sr.lastViewedAt ?? undefined,
        },
      })
      created++
    } catch (e) {
      console.error(`Failed to migrate service record ${sr.id}:`, e)
      failed++
    }
  }

  console.log(`Invoice migration completed. Created: ${created}, Failed: ${failed}`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })

