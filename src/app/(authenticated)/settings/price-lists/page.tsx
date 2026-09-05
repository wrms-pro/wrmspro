import { redirect } from 'next/navigation'
import { getAuthContext } from '@/lib/get-auth-context'
import { withTenant } from '@/lib/tenant-db'
import { getPriceLists } from '@/features/customers/Actions/priceListActions'
import { PriceListsSettings } from './price-lists-settings'

/**
 * Price lists (requirement 53).
 *
 * The part picker is loaded here rather than searched from the client: a
 * workshop's catalogue is bounded and already paginated elsewhere, and a list
 * names a handful of parts at most. Capped so a very large catalogue degrades
 * into "search for the part" rather than into a slow page.
 */
const PART_PICKER_LIMIT = 500

export default async function PriceListsPage() {
  const ctx = await getAuthContext()
  if (!ctx) redirect('/auth/sign-in')

  const [listsResult, parts] = await Promise.all([
    getPriceLists(),
    withTenant(ctx.organizationId, (tx) =>
      tx.inventoryPart.findMany({
        where: { organizationId: ctx.organizationId },
        orderBy: { name: 'asc' },
        take: PART_PICKER_LIMIT,
        select: { id: true, name: true, partNumber: true, sellPrice: true, unitCost: true },
      })
    ),
  ])

  const lists = listsResult.success && listsResult.data ? listsResult.data : []

  return (
    <PriceListsSettings
      lists={lists.map((l) => ({
        id: l.id,
        name: l.name,
        // Decimals cross as strings; the client formats and never sums them.
        partsDiscountPercent: l.partsDiscountPercent.toString(),
        laborRate: l.laborRate ? l.laborRate.toString() : null,
        notes: l.notes,
        customerCount: l._count.customers,
        itemCount: l._count.items,
      }))}
      parts={parts.map((p) => ({
        id: p.id,
        name: p.name,
        partNumber: p.partNumber,
        sellPrice: p.sellPrice.toString(),
      }))}
      partsTruncated={parts.length === PART_PICKER_LIMIT}
    />
  )
}
