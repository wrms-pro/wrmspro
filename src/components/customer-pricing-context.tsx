'use client'

import { createContext, useCallback, useContext } from 'react'
import type { CustomerPriceList } from '@/features/inventory/Lib/partPricing'

/**
 * The price list the customer on this page buys on.
 *
 * A context rather than a prop, following `currency-settings-context`, because
 * the alternative is threading one more argument through ten components on the
 * service page and ten more on the quote page — and a prop chain that long
 * gets dropped in exactly one branch, which is a pricing bug nobody sees until
 * a customer does.
 *
 * The default is "no list", which is the workshop's normal prices. That makes
 * the failure mode of a missing provider an *over*charge relative to the
 * agreement rather than an undercharge — visible to the customer, who will say
 * so, instead of quietly eroding margin.
 */
export interface CustomerPricing {
  /** Percent off parts, as a plain number. 0 or absent means no discount. */
  partsDiscountPercent: number
  /** Hourly labour rate that replaces the workshop's, when the list sets one. */
  laborRate: number | null
  /** Agreed prices by inventory part id. Empty when the list names none. */
  agreedPrices: Record<string, number>
}

const NO_LIST: CustomerPricing = {
  partsDiscountPercent: 0,
  laborRate: null,
  agreedPrices: {},
}

const CustomerPricingContext = createContext<CustomerPricing>(NO_LIST)

export function CustomerPricingProvider({
  pricing,
  children,
}: {
  pricing?: CustomerPricing | null
  children: React.ReactNode
}) {
  return (
    <CustomerPricingContext.Provider value={pricing ?? NO_LIST}>
      {children}
    </CustomerPricingContext.Provider>
  )
}

export function useCustomerPricing() {
  return useContext(CustomerPricingContext)
}

/**
 * The pricing input for one part, ready to hand to `resolvePartPrice`.
 *
 * Returns `undefined` when there is nothing to apply, so a call site can pass
 * it straight through and get exactly the behaviour it had before price lists
 * existed.
 */
export function useCustomerPriceFor(): (
  partId: string | null | undefined
) => CustomerPriceList | undefined {
  const pricing = useCustomerPricing()
  return useCallback(
    (partId) => {
      const fixed = partId ? pricing.agreedPrices[partId] : undefined
      if (fixed === undefined && pricing.partsDiscountPercent <= 0) return undefined
      return {
        partsDiscountPercent: pricing.partsDiscountPercent,
        fixedUnitPrice: fixed,
      }
    },
    [pricing]
  )
}
