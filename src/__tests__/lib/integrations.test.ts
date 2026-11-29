/**
 * The integration boundary.
 *
 * The assertion that matters most is a negative one: a provider that cannot be
 * implemented must never quietly succeed. A stub that returned `{ externalId:
 * 'todo' }` would let an entire invoice-sync feature be built, reviewed and
 * merged against a provider that has never spoken to Xero — and the failure
 * would arrive in production, months later, as "the accounting sync has never
 * worked".
 *
 * So every method of every blocked provider is enumerated here and asserted to
 * throw. Enumerated rather than spot-checked: the one method nobody thought to
 * test is the one that gets a placeholder return value.
 */
import { describe, expect, it } from 'vitest'
import {
  type AccountingProvider,
  InMemoryAccountingProvider,
  MyobProvider,
  XeroProvider,
} from '@/lib/integrations/accounting'
import {
  InMemoryPartsProvider,
  type PartsProvider,
  TradePartsCatalogProvider,
} from '@/lib/integrations/parts'
import { accountingProvider, integrationHealth, partsProvider } from '@/lib/integrations/registry'
import { IntegrationBlockedError } from '@/lib/integrations/types'

const ACCOUNTING_METHODS = ['pushInvoice', 'pushPayment', 'voidInvoice'] as const
const PARTS_METHODS = ['search', 'order'] as const

describe('providers that are blocked', () => {
  it.each([
    ['Xero', () => new XeroProvider()],
    ['MYOB', () => new MyobProvider()],
  ])('%s refuses every accounting method', async (_name, make) => {
    const provider = make()
    for (const method of ACCOUNTING_METHODS) {
      await expect(
        (provider[method] as () => Promise<unknown>).call(provider),
        `${provider.id}.${method} did not refuse`
      ).rejects.toThrow(IntegrationBlockedError)
    }
  })

  it('Trade Parts Catalog refuses every parts method', async () => {
    const provider = new TradePartsCatalogProvider()
    for (const method of PARTS_METHODS) {
      await expect(
        (provider[method] as () => Promise<unknown>).call(provider),
        `trade-parts.${method} did not refuse`
      ).rejects.toThrow(IntegrationBlockedError)
    }
  })

  it('checks every method the interface declares', () => {
    // Guards the guard. A method added to the interface and not to these lists
    // would be untested, and an untested method on a blocked provider is
    // exactly where a placeholder return value survives review.
    const accounting: Record<keyof Omit<AccountingProvider, 'id' | 'health'>, true> = {
      pushInvoice: true,
      pushPayment: true,
      voidInvoice: true,
    }
    const parts: Record<keyof Omit<PartsProvider, 'id' | 'health'>, true> = {
      search: true,
      order: true,
    }
    expect(Object.keys(accounting).sort()).toEqual([...ACCOUNTING_METHODS].sort())
    expect(Object.keys(parts).sort()).toEqual([...PARTS_METHODS].sort())
  })

  it('says what is missing, not merely that it is missing', async () => {
    // "Not implemented" sends someone to read source. The list is what lets a
    // person go and get the thing that is actually needed.
    const error = await new XeroProvider().pushInvoice().catch((e) => e)
    expect(error).toBeInstanceOf(IntegrationBlockedError)
    expect(error.missing.length).toBeGreaterThan(0)
    expect(error.message).toContain('BLOCKED BY EXTERNAL DEPENDENCY')
    for (const item of error.missing) {
      expect(error.message).toContain(item)
    }
  })

  it('reports health rather than throwing it', async () => {
    // A settings screen asking "is this usable" must not have to catch.
    const health = await integrationHealth()
    expect(health.map((h) => h.id).sort()).toEqual(['myob', 'trade-parts', 'xero'])
    for (const entry of health) {
      expect(entry.health.status).toBe('blocked')
    }
  })
})

describe('the registry', () => {
  it('resolves a blocked name to a provider that explains itself', async () => {
    // Not "unknown provider: xero", which tells whoever configured it nothing.
    await expect(accountingProvider('xero').pushInvoice({} as never)).rejects.toThrow(
      /BLOCKED BY EXTERNAL DEPENDENCY/
    )
  })

  it('returns a double only when one is asked for by name', () => {
    expect(accountingProvider('in-memory')).toBeInstanceOf(InMemoryAccountingProvider)
    expect(partsProvider('in-memory')).toBeInstanceOf(InMemoryPartsProvider)
    // Nothing falls back to a double: a misconfiguration must not silently
    // start writing invoices into a Map.
    expect(accountingProvider('xero')).toBeInstanceOf(XeroProvider)
    expect(partsProvider('trade-parts')).toBeInstanceOf(TradePartsCatalogProvider)
  })
})

describe('the accounting double', () => {
  const invoice = {
    invoiceId: 'inv-1',
    invoiceNumber: 'INV-0001',
    issuedAt: new Date('2026-01-05'),
    dueAt: null,
    contact: { customerId: 'c-1', name: 'Ada', email: null, taxId: null },
    lines: [{ description: 'Oil', quantity: '4.5000', unitPrice: '18.9900', taxRate: '25.0000' }],
    taxInclusive: false,
    subtotal: '85.4600',
    taxAmount: '21.3650',
    totalAmount: '106.8250',
    currencyCode: 'NOK',
  }

  it('is idempotent on our id, as the interface requires', async () => {
    const provider = new InMemoryAccountingProvider()
    const first = await provider.pushInvoice(invoice)
    const second = await provider.pushInvoice(invoice)

    // A caller's retry-after-timeout path is tested against this. A double
    // that raised a second document would let a real duplicate-invoice bug
    // pass its own tests.
    expect(second.externalId).toBe(first.externalId)
    expect(provider.invoices.size).toBe(1)
  })

  it('refuses a payment for an invoice it never received', async () => {
    const provider = new InMemoryAccountingProvider()
    await expect(
      provider.pushPayment({
        paymentId: 'p-1',
        invoiceId: 'inv-missing',
        paidAt: new Date(),
        amount: '10.0000',
        currencyCode: 'NOK',
        method: 'card',
      })
    ).rejects.toThrow(/No invoice/)
  })

  it('can be made to fail once, for the caller’s failure path', async () => {
    const provider = new InMemoryAccountingProvider()
    provider.failNext = new Error('gateway timeout')

    await expect(provider.pushInvoice(invoice)).rejects.toThrow('gateway timeout')
    // And only once, so a retry can be exercised straight after.
    await expect(provider.pushInvoice(invoice)).resolves.toMatchObject({
      externalId: expect.any(String),
    })
  })

  it('keeps money as exact strings end to end', async () => {
    const provider = new InMemoryAccountingProvider()
    await provider.pushInvoice(invoice)
    const stored = provider.invoices.get('inv-1')

    // Not a number anywhere. A double on the way to a ledger is where
    // DECIMAL(19,4) stops mattering.
    expect(typeof stored?.totalAmount).toBe('string')
    expect(stored?.totalAmount).toBe('106.8250')
    expect(typeof stored?.lines[0].quantity).toBe('string')
  })
})

describe('the parts double', () => {
  const part = {
    externalId: 'sup-1',
    partNumber: 'OF-1234',
    description: 'Oil filter',
    brand: 'Ryco',
    tradePrice: '12.5000',
    currencyCode: 'AUD',
    quantityAvailable: 4,
    location: 'Sydney',
  }

  it('returns nothing rather than throwing on no match', async () => {
    const provider = new InMemoryPartsProvider()
    provider.catalog.push(part)
    await expect(provider.search({ term: 'brake pad' })).resolves.toEqual([])
  })

  it('is idempotent on our purchase order id', async () => {
    const provider = new InMemoryPartsProvider()
    const order = {
      purchaseOrderId: 'po-1',
      lines: [{ externalId: 'sup-1', quantity: 2 }],
      reference: null,
    }

    const first = await provider.order(order)
    const second = await provider.order(order)

    // A second delivery the workshop did not ask for, and has to pay to send
    // back, is what a non-idempotent retry costs.
    expect(second).toBe(first)
    expect(provider.orders.size).toBe(1)
  })

  it('reports a shortfall as a result, not a failure', async () => {
    const provider = new InMemoryPartsProvider()
    provider.shortStock.set('sup-1', 1)

    const result = await provider.order({
      purchaseOrderId: 'po-2',
      lines: [{ externalId: 'sup-1', quantity: 3 }],
      reference: null,
    })

    // Treating a partly-filled order as an error either loses the part that
    // is coming or orders it twice. Normal trade practice, normal result.
    expect(result.shortfalls).toEqual([{ externalId: 'sup-1', requested: 3, confirmed: 1 }])
    expect(result.externalOrderId).toBeTruthy()
  })

  it('reports no shortfall when the supplier can fill the line', async () => {
    const provider = new InMemoryPartsProvider()
    const result = await provider.order({
      purchaseOrderId: 'po-3',
      lines: [{ externalId: 'sup-1', quantity: 1 }],
      reference: null,
    })
    expect(result.shortfalls).toEqual([])
  })
})
