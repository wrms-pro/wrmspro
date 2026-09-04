'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { revalidatePath } from 'next/cache'
import { SETTING_KEYS } from '../Schema/settingsSchema'
import { calculateStoredTotalsExact } from '@/lib/tax'
import { Money } from '@/lib/money'
import { retotalServiceRecord } from '@/features/vehicles/Lib/retotalServiceRecord'
import { retotalQuote } from '@/features/quotes/Lib/retotalQuote'
import { logger } from '@/lib/logger'
import { columnFromMoney, type DecimalLike, moneyFromColumn } from '@/lib/money-prisma'

/**
 * Bulk tax conversions touch every matching record for the organisation and
 * must be all-or-nothing, so they cannot be chunked into separate
 * transactions. 120s is generous for the ~10k-record scale this is designed
 * for; beyond that these operations need a background job rather than a
 * longer timeout.
 */
const BULK_TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 120_000 }

/**
 * Net -> gross: multiply by (1 + rate/100), exactly, at currency precision.
 *
 * Written as `value * (100 + rate) / 100` so there is one division rather than
 * a division nested inside an addition, and rounded to 2 dp because these are
 * stored, customer-visible line prices.
 */
function grossUp(value: DecimalLike | number, taxRate: DecimalLike | number): string {
  const multiplier = Money.fromString('100').add(moneyFromColumn(taxRate))
  return columnFromMoney(
    moneyFromColumn(value).multiply(multiplier.toString()).divide('100').round(2)
  )
}

/** Gross -> net: the inverse of {@link grossUp}. */
function netDown(value: DecimalLike | number, taxRate: DecimalLike | number): string {
  const divisor = Money.fromString('100').add(moneyFromColumn(taxRate))
  return columnFromMoney(moneyFromColumn(value).multiply('100').divide(divisor.toString()).round(2))
}

/**
 * Apply the current default tax rate from settings to existing ServiceRecords
 * and Quotes whose taxRate is still 0 (i.e. created before the default was set
 * or before the taxRate-on-creation fix). Recalculates taxAmount and
 * totalAmount for each updated record.
 *
 * Records with an explicit taxRate > 0 are left untouched so individual
 * overrides are never clobbered.
 */
const log = logger.child({ component: 'tax-backfill' })

export async function applyTaxRateToExisting() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(
        organizationId,
        async (tx) => {
          // Read current tax settings
          const settings = await tx.appSetting.findMany({
            where: {
              organizationId,
              key: { in: [SETTING_KEYS.TAX_ENABLED, SETTING_KEYS.DEFAULT_TAX_RATE] },
            },
          })
          const settingsMap: Record<string, string> = {}
          for (const s of settings) settingsMap[s.key] = s.value

          const taxEnabled = settingsMap[SETTING_KEYS.TAX_ENABLED] !== 'false'
          const defaultTaxRate = Number(settingsMap[SETTING_KEYS.DEFAULT_TAX_RATE]) || 0

          if (!taxEnabled || defaultTaxRate <= 0) {
            throw new Error('Tax must be enabled and the default tax rate must be greater than 0.')
          }

          // --- Service records (work orders / invoices) ---
          const serviceRecords = await tx.serviceRecord.findMany({
            where: {
              organizationId,
              taxRate: 0,
            },
            select: {
              id: true,
              subtotal: true,
              discountAmount: true,
              taxInclusive: true,
            },
          })

          // --- Quotes ---
          const quotes = await tx.quote.findMany({
            where: {
              organizationId,
              taxRate: 0,
            },
            select: {
              id: true,
              subtotal: true,
              discountAmount: true,
              taxInclusive: true,
            },
          })

          let serviceRecordsUpdated = 0
          let quotesUpdated = 0

          // These rewrite every matching record in one transaction, and each
          // record now costs a re-total (a read of the record, both line tables,
          // and one write) rather than a single update. Prisma's default
          // interactive-transaction timeout is 5s, which a few hundred records
          // will exceed. Raised explicitly so the limit is a stated decision
          // rather than a surprise, and so a partial rewrite can never commit.
          // Logged before the transaction opens. Each of these rewrites every
          // matching record at once under a 120s ceiling, and the cost per record
          // is roughly (parts + labour + 1) statements, so the ceiling is a
          // function of how big the organisation is. Nobody has measured where it
          // lands. If the transaction times out it rolls back, which is the
          // intended outcome, but without this line the operator is left with a
          // bare timeout and no idea how much was attempted.
          log.info('applying the default tax rate to untaxed records', {
            organizationId,
            serviceRecords: serviceRecords.length,
            quotes: quotes.length,
          })

          await withTenant(organizationId, async (tx) => {
            for (const r of serviceRecords) {
              const { taxAmount, totalAmount } = calculateStoredTotalsExact({
                subtotal: moneyFromColumn(r.subtotal),
                discountAmount: moneyFromColumn(r.discountAmount),
                taxRate: defaultTaxRate,
                taxInclusive: r.taxInclusive,
              })
              await tx.serviceRecord.update({
                where: { id: r.id },
                data: {
                  taxRate: defaultTaxRate,
                  taxAmount: columnFromMoney(taxAmount),
                  totalAmount: columnFromMoney(totalAmount),
                },
              })
              serviceRecordsUpdated++
            }

            for (const q of quotes) {
              const { taxAmount, totalAmount } = calculateStoredTotalsExact({
                subtotal: moneyFromColumn(q.subtotal),
                discountAmount: moneyFromColumn(q.discountAmount),
                taxRate: defaultTaxRate,
                taxInclusive: q.taxInclusive,
              })
              await tx.quote.update({
                where: { id: q.id },
                data: {
                  taxRate: defaultTaxRate,
                  taxAmount: columnFromMoney(taxAmount),
                  totalAmount: columnFromMoney(totalAmount),
                },
              })
              quotesUpdated++
            }
            // Options live on the enclosing withTenant: this call joins that
            // transaction rather than opening one, so anything passed here would
            // be ignored.
          })

          revalidatePath('/work-orders')
          revalidatePath('/quotes')
          revalidatePath('/vehicles')

          return {
            serviceRecordsUpdated,
            quotesUpdated,
            taxRate: defaultTaxRate,
          }
        },
        BULK_TRANSACTION_OPTIONS
      ),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'settings.applyTaxRate',
        entity: 'Organization',
        details: {
          key: 'settings_applyTaxRate',
          params: {
            rate: result.taxRate,
            records: result.serviceRecordsUpdated,
            quotes: result.quotesUpdated,
          },
        },
        metadata: {
          taxRate: result.taxRate,
          serviceRecordsUpdated: result.serviceRecordsUpdated,
          quotesUpdated: result.quotesUpdated,
        },
      }),
    }
  )
}

/**
 * Count existing records eligible for the tax backfill (taxRate = 0).
 * Used so the UI can show how many records the button will affect.
 */
export async function getTaxBackfillCounts() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const [serviceRecords, quotes] = await Promise.all([
          tx.serviceRecord.count({
            where: { organizationId, taxRate: 0 },
          }),
          tx.quote.count({
            where: { organizationId, taxRate: 0 },
          }),
        ])
        return { serviceRecords, quotes }
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

/**
 * Count existing exclusive-mode records that can be converted to inclusive.
 */
export async function getInclusiveBackfillCounts() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const [serviceRecords, quotes] = await Promise.all([
          tx.serviceRecord.count({
            where: { organizationId, taxInclusive: false },
          }),
          tx.quote.count({
            where: { organizationId, taxInclusive: false },
          }),
        ])
        return { serviceRecords, quotes }
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

/**
 * Count existing inclusive-mode records that can be converted back to exclusive.
 */
export async function getExclusiveBackfillCounts() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const [serviceRecords, quotes] = await Promise.all([
          tx.serviceRecord.count({
            where: { organizationId, taxInclusive: true },
          }),
          tx.quote.count({
            where: { organizationId, taxInclusive: true },
          }),
        ])
        return { serviceRecords, quotes }
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

/**
 * Convert existing exclusive-tax ServiceRecords and Quotes to inclusive mode.
 *
 * Behaviour: scale every line item price upward by `(1 + taxRate / 100)` so
 * the gross customer-facing total stays IDENTICAL after the conversion. The
 * record's `taxInclusive` flag is set to true, then every total is
 * re-derived from the scaled lines (and should match what was stored before).
 *
 * - Records with `taxInclusive = true` are skipped.
 * - Records with `taxRate = 0` are flag-flipped only (no math needed).
 * - Percentage discounts keep their percent value; the resulting
 *   `discountAmount` scales naturally with the bigger subtotal.
 * - Fixed discounts have their `discountValue` scaled, so the customer still
 *   gets the same effective discount.
 *
 * Totals are re-derived from the scaled lines by retotalServiceRecord /
 * retotalQuote. The previous version scaled the stored subtotal and
 * discountAmount in parallel with the line items, so two independent
 * calculations had to agree; any rounding difference left a record's totals
 * disagreeing with its own lines. Deriving one from the other cannot drift.
 *
 * This is irreversible from a data-shape perspective: the line item prices
 * shown on past invoices will change to display gross prices, even though
 * the customer paid the same total.
 */
export async function convertRecordsToInclusive() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(
        organizationId,
        async (tx) => {
          // --- Service records ---
          const serviceRecords = await tx.serviceRecord.findMany({
            where: {
              organizationId,
              taxInclusive: false,
            },
            select: {
              id: true,
              subtotal: true,
              discountType: true,
              discountValue: true,
              discountAmount: true,
              taxRate: true,
              partItems: { select: { id: true, unitPrice: true, total: true } },
              laborItems: { select: { id: true, rate: true, total: true } },
            },
          })

          // --- Quotes ---
          const quotes = await tx.quote.findMany({
            where: {
              organizationId,
              taxInclusive: false,
            },
            select: {
              id: true,
              subtotal: true,
              discountType: true,
              discountValue: true,
              discountAmount: true,
              taxRate: true,
              partItems: { select: { id: true, unitPrice: true, total: true } },
              laborItems: { select: { id: true, rate: true, total: true } },
            },
          })

          let serviceRecordsUpdated = 0
          let quotesUpdated = 0

          // These rewrite every matching record in one transaction, and each
          // record now costs a re-total (a read of the record, both line tables,
          // and one write) rather than a single update. Prisma's default
          // interactive-transaction timeout is 5s, which a few hundred records
          // will exceed. Raised explicitly so the limit is a stated decision
          // rather than a surprise, and so a partial rewrite can never commit.
          // Logged before the transaction opens. Each of these rewrites every
          // matching record at once under a 120s ceiling, and the cost per record
          // is roughly (parts + labour + 1) statements, so the ceiling is a
          // function of how big the organisation is. Nobody has measured where it
          // lands. If the transaction times out it rolls back, which is the
          // intended outcome, but without this line the operator is left with a
          // bare timeout and no idea how much was attempted.
          log.info('converting records to tax-inclusive prices', {
            organizationId,
            serviceRecords: serviceRecords.length,
            quotes: quotes.length,
          })

          await withTenant(organizationId, async (tx) => {
            for (const r of serviceRecords) {
              // Fixed discount: scale discountValue too. Percentage: leave it alone.
              const newDiscountValue =
                r.discountType === 'fixed' ? grossUp(r.discountValue, r.taxRate) : r.discountValue

              if (moneyFromColumn(r.taxRate).isPositive()) {
                for (const p of r.partItems) {
                  await tx.servicePart.update({
                    where: { id: p.id },
                    data: {
                      unitPrice: grossUp(p.unitPrice, r.taxRate),
                      total: grossUp(p.total, r.taxRate),
                    },
                  })
                }
                for (const l of r.laborItems) {
                  await tx.serviceLabor.update({
                    where: { id: l.id },
                    data: { rate: grossUp(l.rate, r.taxRate), total: grossUp(l.total, r.taxRate) },
                  })
                }
              }

              // Flip the mode and the scaled fixed discount first, then re-derive
              // every total from the lines that were just written. Scaling the
              // stored subtotal in parallel with the lines is what let the two
              // drift apart; deriving one from the other cannot.
              await tx.serviceRecord.update({
                where: { id: r.id },
                data: { taxInclusive: true, discountValue: newDiscountValue },
              })
              await retotalServiceRecord(r.id, organizationId, tx)
              serviceRecordsUpdated++
            }

            for (const q of quotes) {
              const newDiscountValue =
                q.discountType === 'fixed' ? grossUp(q.discountValue, q.taxRate) : q.discountValue

              if (moneyFromColumn(q.taxRate).isPositive()) {
                for (const p of q.partItems) {
                  await tx.quotePart.update({
                    where: { id: p.id },
                    data: {
                      unitPrice: grossUp(p.unitPrice, q.taxRate),
                      total: grossUp(p.total, q.taxRate),
                    },
                  })
                }
                for (const l of q.laborItems) {
                  await tx.quoteLabor.update({
                    where: { id: l.id },
                    data: { rate: grossUp(l.rate, q.taxRate), total: grossUp(l.total, q.taxRate) },
                  })
                }
              }

              await tx.quote.update({
                where: { id: q.id },
                data: { taxInclusive: true, discountValue: newDiscountValue },
              })
              await retotalQuote(q.id, organizationId, tx)
              quotesUpdated++
            }
            // Options live on the enclosing withTenant: this call joins that
            // transaction rather than opening one, so anything passed here would
            // be ignored.
          })

          revalidatePath('/work-orders')
          revalidatePath('/quotes')
          revalidatePath('/vehicles')

          return { serviceRecordsUpdated, quotesUpdated }
        },
        BULK_TRANSACTION_OPTIONS
      ),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'settings.convertToInclusive',
        entity: 'Organization',
        details: {
          key: 'settings_convertToInclusive',
          params: { records: result.serviceRecordsUpdated, quotes: result.quotesUpdated },
        },
        metadata: result,
      }),
    }
  )
}

/**
 * Convert existing inclusive-tax ServiceRecords and Quotes back to exclusive
 * mode. Mirror of `convertRecordsToInclusive`.
 *
 * Behaviour: scale every line item price downward by `(1 + taxRate / 100)` so
 * the gross customer-facing total stays IDENTICAL after the conversion. The
 * record's `taxInclusive` flag is set to false, then every total is
 * re-derived from the scaled lines.
 *
 * - Records with `taxInclusive = false` are skipped.
 * - Records with `taxRate = 0` are flag-flipped only (factor = 1).
 * - Percentage discounts keep their percent value; the resulting
 *   `discountAmount` scales naturally with the smaller subtotal.
 * - Fixed discounts have their `discountValue` scaled, so the customer still
 *   gets the same effective discount.
 *
 * Totals are re-derived from the scaled lines by retotalServiceRecord /
 * retotalQuote. The previous version scaled the stored subtotal and
 * discountAmount in parallel with the line items, so two independent
 * calculations had to agree; any rounding difference left a record's totals
 * disagreeing with its own lines. Deriving one from the other cannot drift.
 *
 * After conversion the printed line item prices on past invoices appear LOWER
 * because they now show the pre-tax amount. The customer paid the same total.
 */
export async function convertRecordsToExclusive() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(
        organizationId,
        async (tx) => {
          const serviceRecords = await tx.serviceRecord.findMany({
            where: {
              organizationId,
              taxInclusive: true,
            },
            select: {
              id: true,
              subtotal: true,
              discountType: true,
              discountValue: true,
              discountAmount: true,
              taxRate: true,
              partItems: { select: { id: true, unitPrice: true, total: true } },
              laborItems: { select: { id: true, rate: true, total: true } },
            },
          })

          const quotes = await tx.quote.findMany({
            where: {
              organizationId,
              taxInclusive: true,
            },
            select: {
              id: true,
              subtotal: true,
              discountType: true,
              discountValue: true,
              discountAmount: true,
              taxRate: true,
              partItems: { select: { id: true, unitPrice: true, total: true } },
              laborItems: { select: { id: true, rate: true, total: true } },
            },
          })

          let serviceRecordsUpdated = 0
          let quotesUpdated = 0

          // These rewrite every matching record in one transaction, and each
          // record now costs a re-total (a read of the record, both line tables,
          // and one write) rather than a single update. Prisma's default
          // interactive-transaction timeout is 5s, which a few hundred records
          // will exceed. Raised explicitly so the limit is a stated decision
          // rather than a surprise, and so a partial rewrite can never commit.
          // Logged before the transaction opens. Each of these rewrites every
          // matching record at once under a 120s ceiling, and the cost per record
          // is roughly (parts + labour + 1) statements, so the ceiling is a
          // function of how big the organisation is. Nobody has measured where it
          // lands. If the transaction times out it rolls back, which is the
          // intended outcome, but without this line the operator is left with a
          // bare timeout and no idea how much was attempted.
          log.info('converting records to tax-exclusive prices', {
            organizationId,
            serviceRecords: serviceRecords.length,
            quotes: quotes.length,
          })

          await withTenant(organizationId, async (tx) => {
            for (const r of serviceRecords) {
              const newDiscountValue =
                r.discountType === 'fixed' ? netDown(r.discountValue, r.taxRate) : r.discountValue

              if (moneyFromColumn(r.taxRate).isPositive()) {
                for (const p of r.partItems) {
                  await tx.servicePart.update({
                    where: { id: p.id },
                    data: {
                      unitPrice: netDown(p.unitPrice, r.taxRate),
                      total: netDown(p.total, r.taxRate),
                    },
                  })
                }
                for (const l of r.laborItems) {
                  await tx.serviceLabor.update({
                    where: { id: l.id },
                    data: { rate: netDown(l.rate, r.taxRate), total: netDown(l.total, r.taxRate) },
                  })
                }
              }

              await tx.serviceRecord.update({
                where: { id: r.id },
                data: { taxInclusive: false, discountValue: newDiscountValue },
              })
              await retotalServiceRecord(r.id, organizationId, tx)
              serviceRecordsUpdated++
            }

            for (const q of quotes) {
              const newDiscountValue =
                q.discountType === 'fixed' ? netDown(q.discountValue, q.taxRate) : q.discountValue

              if (moneyFromColumn(q.taxRate).isPositive()) {
                for (const p of q.partItems) {
                  await tx.quotePart.update({
                    where: { id: p.id },
                    data: {
                      unitPrice: netDown(p.unitPrice, q.taxRate),
                      total: netDown(p.total, q.taxRate),
                    },
                  })
                }
                for (const l of q.laborItems) {
                  await tx.quoteLabor.update({
                    where: { id: l.id },
                    data: { rate: netDown(l.rate, q.taxRate), total: netDown(l.total, q.taxRate) },
                  })
                }
              }

              await tx.quote.update({
                where: { id: q.id },
                data: { taxInclusive: false, discountValue: newDiscountValue },
              })
              await retotalQuote(q.id, organizationId, tx)
              quotesUpdated++
            }
            // Options live on the enclosing withTenant: this call joins that
            // transaction rather than opening one, so anything passed here would
            // be ignored.
          })

          revalidatePath('/work-orders')
          revalidatePath('/quotes')
          revalidatePath('/vehicles')

          return { serviceRecordsUpdated, quotesUpdated }
        },
        BULK_TRANSACTION_OPTIONS
      ),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'settings.convertToExclusive',
        entity: 'Organization',
        details: {
          key: 'settings_convertToExclusive',
          params: { records: result.serviceRecordsUpdated, quotes: result.quotesUpdated },
        },
        metadata: result,
      }),
    }
  )
}
