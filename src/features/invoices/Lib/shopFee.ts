import { Money } from '@/lib/money'

export interface ShopFeeConfig {
  enabled: boolean
  name: string
  /** When true, applies to both work orders/invoices and quotes. When false, work orders/invoices only. */
  applyToWorkOrdersAndQuotes: boolean
  percent: number
  maxCap: number | null
}

/**
 * Parse shop fee configuration from an organization's AppSetting key-value map.
 */
export function readShopFeeConfig(settings: Record<string, string | undefined>): ShopFeeConfig {
  const enabled = settings['invoice.shopFeeEnabled'] === 'true'
  const rawName = (settings['invoice.shopFeeName'] ?? '').trim()
  const name = rawName || 'Shop supplies'
  const appliesToRaw = settings['invoice.shopFeeAppliesTo']
  const applyToWorkOrdersAndQuotes = appliesToRaw !== 'work_orders_only' && appliesToRaw !== 'false'
  const rawPercent = Number(settings['invoice.shopFeePercent'])
  const percent = Number.isFinite(rawPercent) && rawPercent > 0 ? Math.min(rawPercent, 100) : 0
  const rawCapStr = (settings['invoice.shopFeeCap'] ?? '').trim()
  const parsedCap = rawCapStr === '' ? null : Number(rawCapStr)
  const maxCap =
    parsedCap !== null && Number.isFinite(parsedCap) && parsedCap >= 0 ? parsedCap : null

  return {
    enabled,
    name,
    applyToWorkOrdersAndQuotes,
    percent,
    maxCap,
  }
}

/**
 * Computes exact Shop Fee using integer-minor-unit Money math.
 * Applied as a percentage of (labor + parts), capped at `maxCap` if set.
 */
export function calculateShopFee(params: {
  laborSubtotal: Money
  partsSubtotal: Money
  config: ShopFeeConfig
  documentType: 'invoice' | 'work_order' | 'quote'
}): { amount: Money; name: string | null } {
  const { laborSubtotal, partsSubtotal, config, documentType } = params
  if (!config.enabled || config.percent <= 0) {
    return { amount: Money.zero(), name: null }
  }
  if (documentType === 'quote' && !config.applyToWorkOrdersAndQuotes) {
    return { amount: Money.zero(), name: null }
  }

  const base = laborSubtotal.add(partsSubtotal)
  if (!base.isPositive()) {
    return { amount: Money.zero(), name: null }
  }

  let fee = base.multiply(config.percent).divide(100).round(2)
  if (config.maxCap !== null) {
    const cap = Money.fromNumber(config.maxCap).round(2)
    if (fee.greaterThan(cap)) {
      fee = cap
    }
  }

  return {
    amount: fee.isPositive() ? fee : Money.zero(),
    name: fee.isPositive() ? config.name : null,
  }
}
