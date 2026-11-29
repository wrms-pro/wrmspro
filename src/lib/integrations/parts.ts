import { IntegrationBlockedError, type ProviderHealth } from './types'

/**
 * Looking parts up in a supplier's catalogue and ordering them.
 *
 * Shaped from what this application does with parts — search, price, order
 * against a purchase order — rather than from any supplier's API, which
 * nobody here has seen. See `types.ts` for why that distinction matters.
 *
 * Prices are exact decimal strings for the same reason they are everywhere
 * else: a trade price that arrives as a double becomes a purchase order total
 * that disagrees with the supplier's invoice.
 */

export interface PartSearchQuery {
  /** A part number, an OEM number, or free text. */
  term: string
  /** Narrows by vehicle when the supplier supports it. */
  vehicle?: { make: string; model: string; year: number; vin?: string }
  limit?: number
}

export interface CatalogPart {
  /** The supplier's own identifier, which is what an order refers to. */
  externalId: string
  partNumber: string
  description: string
  brand: string | null
  /** Exact decimal string. What this workshop pays, not the retail price. */
  tradePrice: string
  currencyCode: string
  /** Null when the supplier does not publish it. Not zero — zero means none. */
  quantityAvailable: number | null
  /** Where it is, when the supplier says: a branch name, a warehouse. */
  location: string | null
}

export interface PartsOrderLine {
  externalId: string
  quantity: number
}

export interface PartsOrder {
  /** Our purchase order id, so a retry can be recognised. */
  purchaseOrderId: string
  lines: readonly PartsOrderLine[]
  /** Free text the supplier prints on the delivery note. */
  reference: string | null
}

export interface PartsOrderResult {
  /** The supplier's order reference, stored against our purchase order. */
  externalOrderId: string
  /** When the supplier says it will arrive, if they say. */
  expectedAt: Date | null
  /**
   * Lines the supplier could not fill, with what they could.
   *
   * Empty is the good case. Not an error: a partly-filled order is normal
   * trade practice, and treating it as a failure would either lose the part
   * that *is* coming or order it twice.
   */
  shortfalls: readonly { externalId: string; requested: number; confirmed: number }[]
}

export interface PartsProvider {
  readonly id: string

  health(): Promise<ProviderHealth>

  /** Look a part up. Returns an empty list rather than throwing on no match. */
  search(query: PartSearchQuery): Promise<CatalogPart[]>

  /**
   * Place an order.
   *
   * Must be idempotent on `order.purchaseOrderId`: a retry after a timeout
   * has to return the existing order, because the alternative is a second
   * delivery the workshop did not ask for and has to pay to send back.
   */
  order(order: PartsOrder): Promise<PartsOrderResult>
}

/**
 * Trade Parts Catalog. Not implemented.
 *
 * This is the one the roadmap flags hardest: unlike Xero and MYOB, it is not
 * established that a public API exists at all. That question has to be
 * answered before the work can even be estimated.
 */
export class TradePartsCatalogProvider implements PartsProvider {
  readonly id = 'trade-parts'

  private static readonly BLOCKED = {
    provider: 'Trade Parts Catalog',
    missing: [
      'confirmation that a public or partner API exists — this is not established, and everything else depends on it',
      'commercial terms: API access for trade accounts is usually negotiated, not self-serve',
      'a trade account number and API credentials for at least one test account',
      'documentation of the catalogue identifiers, so a part can be matched to one already in inventory',
      'whether ordering is available through the API or only quoting',
    ],
  } as const

  async health(): Promise<ProviderHealth> {
    return { status: 'blocked', ...TradePartsCatalogProvider.BLOCKED }
  }

  async search(): Promise<CatalogPart[]> {
    throw new IntegrationBlockedError(TradePartsCatalogProvider.BLOCKED)
  }

  async order(): Promise<PartsOrderResult> {
    throw new IntegrationBlockedError(TradePartsCatalogProvider.BLOCKED)
  }
}

/**
 * A test double, not a simulation of any supplier.
 *
 * Its catalogue is whatever a test puts in it. It exists so the ordering flow
 * — matching a catalogue part to one in inventory, handling a shortfall,
 * retrying a timed-out order — can be built and tested before anyone has
 * spoken to a supplier.
 */
export class InMemoryPartsProvider implements PartsProvider {
  readonly id = 'in-memory'

  readonly catalog: CatalogPart[] = []
  readonly orders = new Map<string, PartsOrderResult>()

  /** Set to make the next call throw, for testing a caller's failure path. */
  failNext: Error | null = null

  /** Lines the double will refuse to fill, by external id, and by how many. */
  readonly shortStock = new Map<string, number>()

  async health(): Promise<ProviderHealth> {
    return { status: 'ready' }
  }

  private check() {
    if (this.failNext) {
      const error = this.failNext
      this.failNext = null
      throw error
    }
  }

  async search(query: PartSearchQuery): Promise<CatalogPart[]> {
    this.check()
    const term = query.term.trim().toLowerCase()
    if (!term) return []
    const hits = this.catalog.filter(
      (part) =>
        part.partNumber.toLowerCase().includes(term) ||
        part.description.toLowerCase().includes(term)
    )
    return hits.slice(0, query.limit ?? hits.length)
  }

  async order(order: PartsOrder): Promise<PartsOrderResult> {
    this.check()

    // Idempotent on our id, as the interface requires. A double that placed a
    // second order would let a caller's retry bug pass its own tests.
    const existing = this.orders.get(order.purchaseOrderId)
    if (existing) return existing

    const shortfalls = order.lines.flatMap((line) => {
      const available = this.shortStock.get(line.externalId)
      if (available === undefined || available >= line.quantity) return []
      return [{ externalId: line.externalId, requested: line.quantity, confirmed: available }]
    })

    const result: PartsOrderResult = {
      externalOrderId: `mem-order-${order.purchaseOrderId}`,
      expectedAt: null,
      shortfalls,
    }
    this.orders.set(order.purchaseOrderId, result)
    return result
  }
}
