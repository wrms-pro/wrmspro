import 'server-only'
import { withTenant } from '@/lib/tenant-db'
import type { CustomerPricing } from '@/components/customer-pricing-context'

/**
 * The pricing terms a customer buys on, ready for the provider.
 *
 * Server-side and shared, so the service page and the quote page cannot end up
 * resolving this differently — the whole point of a price list is that the
 * same part costs the same wherever it is added to a job.
 *
 * Returns null for a customer on no list, and for no customer at all (a
 * counter sale). Null means the workshop's normal prices, which is what the
 * provider treats as its default.
 */
export async function loadCustomerPricing(
  organizationId: string,
  customerId: string | null | undefined
): Promise<CustomerPricing | null> {
  if (!customerId) return null

  const customer = await withTenant(organizationId, (tx) =>
    tx.customer.findFirst({
      where: { id: customerId, organizationId },
      select: {
        priceList: {
          select: {
            partsDiscountPercent: true,
            laborRate: true,
            // Bounded: an agreement names a handful of parts, not a catalogue.
            // A list that somehow held more than this would price its first
            // thousand parts and quietly ignore the rest, so the bound is
            // generous enough that the case does not arise.
            items: { select: { inventoryPartId: true, unitPrice: true }, take: 1000 },
          },
        },
      },
    })
  )

  const list = customer?.priceList
  if (!list) return null

  const agreedPrices: Record<string, number> = {}
  for (const item of list.items) {
    // Number at the edge, and only here: these cross to a client component and
    // are compared and multiplied by `Money` on the way back out.
    agreedPrices[item.inventoryPartId] = Number(item.unitPrice)
  }

  return {
    partsDiscountPercent: Number(list.partsDiscountPercent),
    laborRate: list.laborRate == null ? null : Number(list.laborRate),
    agreedPrices,
  }
}
