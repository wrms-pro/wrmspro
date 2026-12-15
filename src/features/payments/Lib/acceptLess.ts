/**
 * Ported from TorqVoice PR #714 (Elastic License 2.0, Copyright Origo One / TorqVoice contributors)
 * and adapted for WRMS Pro (Australian GST, exact `Money` arithmetic, and `calculateStoredTotalsExact`).
 * See docs/legal/third-party-software.md.
 */
import { Money } from '@/lib/money'
import { calculateStoredTotalsExact } from '@/lib/tax'

export function roundMoney2(value: number): number {
  return Money.fromNumber(value).round(2).toNumber()
}

export type AcceptLessTotals = {
  discountAmount: number
  subtotal: number
  taxAmount: number
  totalAmount: number
}

export type AcceptLessResult =
  | { totals: AcceptLessTotals }
  /** No cent-level discount lands exactly on the accepted amount due to tax rounding; nearest reachable totals are returned. */
  | { unreachable: { below: number; above: number } }

/**
 * Computes the fixed discount that brings an invoice's total to the exact
 * amount the customer paid ("Accept less") across both tax-inclusive and
 * tax-exclusive Australian GST modes.
 */
export function acceptLessTotals(args: {
  subtotal: number
  taxRate: number
  taxInclusive: boolean
  accepted: number
}): AcceptLessResult | null {
  const subtotalMoney = Money.fromNumber(args.subtotal).round(2)
  const subtotal = subtotalMoney.toNumber()
  const target = roundMoney2(args.accepted)
  if (subtotal <= 0 || target <= 0) return null

  const totalsFor = (discountAmount: number): AcceptLessTotals => {
    const computed = calculateStoredTotalsExact({
      subtotal: subtotalMoney,
      discountAmount: Money.fromNumber(discountAmount),
      taxRate: args.taxRate,
      taxInclusive: args.taxInclusive,
    })
    return {
      discountAmount: roundMoney2(discountAmount),
      subtotal: computed.subtotal.round(2).toNumber(),
      taxAmount: computed.taxAmount.round(2).toNumber(),
      totalAmount: computed.totalAmount.round(2).toNumber(),
    }
  }

  if (target > totalsFor(0).totalAmount) return null

  let low = 0
  let high = Math.round(subtotal * 100)
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (totalsFor(mid / 100).totalAmount <= target) {
      high = mid
    } else {
      low = mid + 1
    }
  }

  const at = totalsFor(low / 100)
  if (at.totalAmount === target) {
    return { totals: at }
  }

  const above = totalsFor(Math.max(0, low - 1) / 100).totalAmount
  return { unreachable: { below: at.totalAmount, above } }
}
