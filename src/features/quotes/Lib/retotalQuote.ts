import type { Prisma } from '@prisma/client'
import { db } from '@/lib/db'
import { Money } from '@/lib/money'
import { columnFromMoney, moneyFromColumn } from '@/lib/money-prisma'
import { calculateDiscountAmountExact, calculateStoredTotalsExact } from '@/lib/tax'
import { calculateShopFee, readShopFeeConfig } from '@/features/invoices/Lib/shopFee'

/**
 * Re-totals a quote from its line items.
 *
 * The quote editor computes totals in the browser for live feedback and sends
 * them along with the save. Those values were previously written straight to
 * the database, which made the client authoritative for money: stored totals
 * were whatever the browser calculated, never checked against the lines saved
 * in the same request.
 *
 * That also let the server contradict itself. createQuote applies the
 * organisation's default tax rate when the caller sends 0, and forces the rate
 * to 0 for a tax-exempt customer -- but it adjusted neither taxAmount nor
 * totalAmount to match, so the stored total could disagree with the stored
 * rate it was supposedly derived from.
 *
 * Calling this at the end of the write transaction makes the server the source
 * of truth. The client's figures become advisory, which is all they should
 * ever have been.
 *
 * Mirrors retotalServiceRecord, with one difference the domain requires:
 * `excluded` lines are optional extras and stay out of the subtotal.
 *
 * Returns the updated row so callers can hand back totals the server actually
 * stored, rather than the pre-retotal object they created a moment earlier.
 */
export async function retotalQuote(
  quoteId: string,
  organizationId: string,
  tx: Prisma.TransactionClient | typeof db = db
) {
  // Scoped here rather than trusting the caller, for the same reason as
  // retotalServiceRecord: a shared helper that writes money by id must be safe
  // on its own terms.
  const quote = await tx.quote.findFirst({
    where: { id: quoteId, organizationId },
    select: { discountType: true, discountValue: true, taxRate: true, taxInclusive: true },
  })
  if (!quote) return null

  const [parts, labor, rawFeeSettingRows] = await Promise.all([
    tx.quotePart.findMany({ where: { quoteId }, select: { total: true, excluded: true } }),
    tx.quoteLabor.findMany({ where: { quoteId }, select: { total: true, excluded: true } }),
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
  const partsSubtotal = Money.sum(
    parts.filter((line) => !line.excluded).map((line) => moneyFromColumn(line.total))
  )
  const laborSubtotal = Money.sum(
    labor.filter((line) => !line.excluded).map((line) => moneyFromColumn(line.total))
  )
  const shopFee = calculateShopFee({
    partsSubtotal,
    laborSubtotal,
    config: shopFeeConfig,
    documentType: 'quote',
  })

  const subtotal = partsSubtotal.add(laborSubtotal).add(shopFee.amount)
  const discountAmount = calculateDiscountAmountExact({
    subtotal,
    discountType: quote.discountType,
    discountValue: moneyFromColumn(quote.discountValue ?? 0),
  })

  const stored = calculateStoredTotalsExact({
    subtotal,
    discountAmount,
    taxRate: quote.taxRate,
    taxInclusive: quote.taxInclusive,
  })

  const updateData: {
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
    updateData.shopFeeAmount = columnFromMoney(shopFee.amount)
    updateData.shopFeeName = shopFee.name
  }

  return tx.quote.update({
    where: { id: quoteId },
    data: updateData,
  })
}
