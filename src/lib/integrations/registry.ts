import {
  type AccountingProvider,
  InMemoryAccountingProvider,
  MyobProvider,
  XeroProvider,
} from './accounting'
import { InMemoryPartsProvider, type PartsProvider, TradePartsCatalogProvider } from './parts'
import type { AccountingProviderId, PartsProviderId, ProviderHealth } from './types'

/**
 * Which provider a name resolves to.
 *
 * The blocked providers are here on purpose. Leaving them out would make
 * 'xero' an unknown provider, and "unknown provider: xero" tells whoever
 * configured it nothing — where `IntegrationBlockedError` tells them exactly
 * what is missing and who has to supply it.
 *
 * The in-memory doubles are reachable by name so tests can select them the
 * same way production selects a real one. They are not a fallback: nothing
 * resolves to them by accident, because the name has to be asked for.
 */

export function accountingProvider(id: AccountingProviderId): AccountingProvider {
  switch (id) {
    case 'xero':
      return new XeroProvider()
    case 'myob':
      return new MyobProvider()
    case 'in-memory':
      return new InMemoryAccountingProvider()
  }
}

export function partsProvider(id: PartsProviderId): PartsProvider {
  switch (id) {
    case 'trade-parts':
      return new TradePartsCatalogProvider()
    case 'in-memory':
      return new InMemoryPartsProvider()
  }
}

/**
 * What every integration is currently able to do.
 *
 * For a settings screen, and for answering "can we invoice through Xero yet"
 * without reading source. `health()` never throws — a blocked provider is a
 * state to report, not an error to handle.
 */
export async function integrationHealth(): Promise<
  { kind: 'accounting' | 'parts'; id: string; health: ProviderHealth }[]
> {
  const providers = [
    { kind: 'accounting' as const, provider: new XeroProvider() },
    { kind: 'accounting' as const, provider: new MyobProvider() },
    { kind: 'parts' as const, provider: new TradePartsCatalogProvider() },
  ]

  return Promise.all(
    providers.map(async ({ kind, provider }) => ({
      kind,
      id: provider.id,
      health: await provider.health(),
    }))
  )
}
