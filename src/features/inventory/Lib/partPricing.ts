/**
 * The single source of truth for every money figure derived from a stocked
 * part: what the customer is charged, the markup that price implies, and the
 * line total that follows from it.
 *
 * It exists because these rules were duplicated. The inventory picker had the
 * full fallback chain; the inline name suggestion used `sellPrice` directly,
 * so any part whose sell price was never filled in landed on the line at zero.
 * The same cost-plus-markup formula was then written out by hand in four more
 * places (barcode scan, the row reducer, apply-markup-to-all, and the part
 * form), each free to drift from the others. Nothing here should be inlined at
 * a call site again: a pricing rule that disagrees with itself bills the wrong
 * amount silently, and no test at the call site catches it.
 *
 * Two different units are in play, and they are not interchangeable:
 *  - `defaultMarkupPercent` is a percentage on a job or quote line. 50 means
 *    cost + 50%.
 *  - `markupMultiplier` multiplies cost in the inventory catalog form. 1.5
 *    means the same thing as a 50 percent markup.
 */

import { Money } from '@/lib/money'
import { type DecimalLike } from '@/lib/money-prisma'

export interface PricedPart {
  unitCost: DecimalLike | number
  sellPrice: DecimalLike | number
}

export interface PricingSettings {
  /** Org default markup %, applied to cost when the setting below is on. */
  defaultMarkupPercent?: number
  /** When true, inventory parts are priced from cost + default markup. */
  markupAppliesToInventory?: boolean
  /**
   * The terms this customer buys on, if any. Absent means the workshop's
   * normal prices, which is what every customer had before price lists
   * existed and is still the case for most.
   */
  priceList?: CustomerPriceList
}

/**
 * What a price list can say about a part.
 *
 * Deliberately not the Prisma row: this module is imported by client
 * components, and the caller reduces the list to the one part in hand before
 * calling. `fixedUnitPrice` is already looked up.
 */
export interface CustomerPriceList {
  /** Percent off the price the workshop would otherwise charge. */
  partsDiscountPercent?: DecimalLike | number
  /**
   * An agreed price for this specific part, if the list names one.
   *
   * When present it wins outright and the discount is *not* applied on top: a
   * negotiated price is the whole agreement, not a starting point for a
   * further reduction. Getting that backwards bills a contract customer less
   * than the contract says, quietly, on every line.
   */
  fixedUnitPrice?: DecimalLike | number | null
}

export interface ResolvedPrice {
  unitPrice: number
  /** Kept in step with unitPrice so the displayed margin matches reality. */
  markupPercent: number
}

/**
 * Money is held to the cent, so every derived amount rounds the same way.
 *
 * Binary floats cannot represent most decimal amounts exactly, so a bare
 * `cost * 1.5` yields values like 44.980000000000004. Left unrounded those
 * reach the database and are summed into subtotals, where the error compounds
 * into a visible penny discrepancy on the document.
 */
export function roundMoney(value: unknown): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return 0
  // Money reads the double's shortest round-tripping decimal form, so a
  // product held as 49.974999999999994 is understood as the 49.975 it was
  // meant to be and rounds half-up to 49.98 -- without the significant-digit
  // heuristic this used to need. Rounding is symmetric about zero, so a credit
  // line rounds by the same magnitude as the charge it reverses.
  //
  // Prefer the helpers below to calling this on a float product: they compute
  // the product itself in exact decimal, so the noise never appears at all.
  return Money.fromNumber(parsed).round(2).toNumber()
}

/**
 * Read a value that may still be raw input from a number field.
 *
 * These fields store whatever the input produced, so a cleared box holds `""`
 * rather than a number, despite what the row types claim.
 */
function parseNumber(value: unknown): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * Read a line quantity that may still be raw input.
 *
 * Every total is derived as quantity * unitPrice, so this follows that same
 * rule and keeps the two in step: an unusable value reads as 0, and a
 * deliberate 0 stays 0 instead of being rounded up to 1.
 */
export function parseQuantity(value: unknown): number {
  return parseNumber(value)
}

/**
 * Customer price for a part bought at `cost` and sold at `markupPercent` over
 * it. A markup of 0 sells at cost; there is no hidden floor.
 */
export function priceFromCostAndMarkup(cost: unknown, markupPercent: unknown): number {
  const multiplier = Money.fromString('100').add(Money.fromNumber(parseNumber(markupPercent)))
  return Money.fromNumber(parseNumber(cost))
    .multiply(multiplier.toString())
    .divide('100')
    .round(2)
    .toNumber()
}

/**
 * Catalog sell price for a part bought at `cost`, using the inventory form's
 * multiplier rather than a percentage. A multiplier of 1.5 equals a 50 percent
 * markup; see the note at the top of this file.
 */
export function priceFromCostAndMultiplier(cost: unknown, multiplier: unknown): number {
  return Money.fromNumber(parseNumber(cost))
    .multiply(parseNumber(multiplier))
    .round(2)
    .toNumber()
}

/**
 * The inverse of {@link priceFromCostAndMarkup}: what markup does this price
 * imply over this cost?
 *
 * Held to one decimal, which is what the markup field accepts. With no cost
 * recorded there is no meaningful percentage, so the price is treated as a
 * free override at 0 rather than reported as an infinite margin.
 */
export function markupFromCostAndPrice(cost: unknown, price: unknown): number {
  const parsedCost = parseNumber(cost)
  if (parsedCost <= 0) return 0
  return Math.round((parseNumber(price) / parsedCost - 1) * 1000) / 10
}

/**
 * What a line is worth. Rounded to the cent for the same reason every other
 * amount here is: this value is stored and then summed into a subtotal.
 */
export function lineTotal(quantity: unknown, unitPrice: unknown): number {
  return Money.fromNumber(parseNumber(unitPrice))
    .multiply(parseQuantity(quantity))
    .round(2)
    .toNumber()
}

/**
 * Turn the raw settings map into the pricing inputs the rest of this module
 * takes. Settings are stored as strings, so a missing or unparseable value has
 * to read as "no markup" rather than NaN.
 */
export function readPartsPricingSettings(
  settings: Record<string, string | undefined>,
  keys: { defaultMarkupPercent: string; markupAppliesToInventory: string },
): Required<Omit<PricingSettings, 'priceList'>> {
  // `priceList` is deliberately not in the return type: it comes from the
  // customer, not from the workshop's settings, and the two are merged by the
  // caller that knows which customer the job is for.
  return {
    defaultMarkupPercent: parseNumber(settings[keys.defaultMarkupPercent]),
    markupAppliesToInventory: settings[keys.markupAppliesToInventory] === 'true',
  }
}

export function resolvePartPrice(
  part: PricedPart,
  {
    defaultMarkupPercent = 0,
    markupAppliesToInventory = false,
    priceList,
  }: PricingSettings = {},
): ResolvedPrice {
  const cost = parseNumber(part.unitCost)
  const sell = parseNumber(part.sellPrice)

  // A price the customer's list names for this part is the agreement, and it
  // ends the question: no markup, no discount on top. Checked first for that
  // reason — everything below is what the workshop *would* have charged.
  //
  // `!= null` rather than truthiness, because a contract price of zero is a
  // real thing (a part supplied free under warranty) and must not fall through
  // to being billed at cost.
  if (priceList?.fixedUnitPrice != null) {
    const agreed = parseNumber(priceList.fixedUnitPrice)
    return { unitPrice: roundMoney(agreed), markupPercent: markupFromCostAndPrice(cost, agreed) }
  }

  const base = (() => {
    // The workshop prices parts from cost plus a house markup.
    if (markupAppliesToInventory && defaultMarkupPercent > 0) {
      return {
        unitPrice: priceFromCostAndMarkup(cost, defaultMarkupPercent),
        markupPercent: defaultMarkupPercent,
      }
    }

    // Otherwise the part's own sell price wins. Falling back to cost matters:
    // a part with no sell price set would otherwise be billed at zero, which is
    // worse than billing at cost and far easier to miss.
    return { unitPrice: sell > 0 ? sell : cost, markupPercent: 0 }
  })()

  const discount = parseNumber(priceList?.partsDiscountPercent)
  if (discount <= 0) return base

  // Exact, and rounded once. `price * (1 - 0.1)` in doubles gives 44.9999… for
  // a 49.99 part at 10% off, which floors to a cent less than the customer is
  // owed — every line, in the customer's favour, invisibly.
  const unitPrice = Money.fromNumber(base.unitPrice)
    .multiply(Money.fromString('100').subtract(Money.fromNumber(discount)).toString())
    .divide('100')
    .round(2)
    .toNumber()

  // The margin has to follow the price actually charged, or the reported
  // markup describes a sale that did not happen.
  return { unitPrice, markupPercent: markupFromCostAndPrice(cost, unitPrice) }
}
