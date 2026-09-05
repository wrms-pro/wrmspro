import { IntegrationBlockedError, type ProviderHealth } from './types'

/**
 * Pushing invoices and payments to an accounting package.
 *
 * The shapes below are what this application holds, not what any particular
 * package accepts — mapping between the two is each provider's job, and doing
 * it here would bake one vendor's vocabulary into everyone else's.
 *
 * Money crosses as an exact decimal string, never a number. Every amount in
 * this codebase is `DECIMAL(19,4)` for the reason ADR-010 records, and a
 * double on the way to an accounting ledger is precisely where that would stop
 * mattering.
 */

export interface AccountingContact {
  /** Our id, so a provider can keep its own mapping. */
  customerId: string
  name: string
  email: string | null
  taxId: string | null
}

export interface AccountingLine {
  description: string
  /** Exact decimal string. Fractional to four places for oil and fluids. */
  quantity: string
  unitPrice: string
  /** Percent, exact. Zero for a tax-exempt customer or an exempt line. */
  taxRate: string
}

export interface AccountingInvoice {
  /** Our id. A provider returns its own and the caller stores the pair. */
  invoiceId: string
  invoiceNumber: string | null
  issuedAt: Date
  dueAt: Date | null
  contact: AccountingContact
  lines: readonly AccountingLine[]
  /** Whether `unitPrice` on each line already includes tax. */
  taxInclusive: boolean
  /** Exact decimal strings, as stored. */
  subtotal: string
  taxAmount: string
  totalAmount: string
  currencyCode: string
}

export interface AccountingPayment {
  paymentId: string
  /** The invoice this settles, by our id. */
  invoiceId: string
  paidAt: Date
  amount: string
  currencyCode: string
  /** 'card', 'cash', 'stripe' — our vocabulary, mapped by the provider. */
  method: string
}

/** What a provider gives back, so the caller can store the mapping. */
export interface PushResult {
  /** The provider's own identifier for what was pushed. */
  externalId: string
  /** A link a human can open, when the provider offers one. */
  url?: string
}

export interface AccountingProvider {
  readonly id: string

  /** Whether this provider can be used at all, and why not when it cannot. */
  health(): Promise<ProviderHealth>

  /**
   * Send an invoice.
   *
   * Must be idempotent on `invoice.invoiceId`: a retry after a timeout has to
   * update the existing document rather than raise a second one, because the
   * caller cannot tell a lost response from a lost request.
   */
  pushInvoice(invoice: AccountingInvoice): Promise<PushResult>

  /** Record a payment against an already-pushed invoice. Idempotent on `paymentId`. */
  pushPayment(payment: AccountingPayment): Promise<PushResult>

  /**
   * Void a document that was already sent.
   *
   * Separate from deleting: accounting packages do not delete issued
   * documents, for the same reason `invoiceStatus.ts` gives for not deleting
   * them here.
   */
  voidInvoice(invoiceId: string, reason: string): Promise<void>
}

/**
 * Xero. Not implemented.
 *
 * Every method refuses. It is a named class rather than an absent one so the
 * registry can resolve 'xero' and fail with something a person can act on,
 * instead of "unknown provider".
 */
export class XeroProvider implements AccountingProvider {
  readonly id = 'xero'

  private static readonly BLOCKED = {
    provider: 'Xero',
    missing: [
      'a Xero developer app and its client id/secret',
      'the OAuth 2.0 redirect flow, which needs a public callback URL',
      'confirmation of which Xero API scopes the plan allows (accounting.transactions is the minimum)',
      'a decision on tenant mapping: one Xero organisation per workshop, or one shared',
    ],
  } as const

  async health(): Promise<ProviderHealth> {
    return { status: 'blocked', ...XeroProvider.BLOCKED }
  }

  async pushInvoice(): Promise<PushResult> {
    throw new IntegrationBlockedError(XeroProvider.BLOCKED)
  }

  async pushPayment(): Promise<PushResult> {
    throw new IntegrationBlockedError(XeroProvider.BLOCKED)
  }

  async voidInvoice(): Promise<void> {
    throw new IntegrationBlockedError(XeroProvider.BLOCKED)
  }
}

/** MYOB. Not implemented; see `XeroProvider` for why these are shaped this way. */
export class MyobProvider implements AccountingProvider {
  readonly id = 'myob'

  private static readonly BLOCKED = {
    provider: 'MYOB',
    missing: [
      'an MYOB developer key and secret',
      'confirmation of which product is being integrated — AccountRight and Essentials are different APIs',
      'for AccountRight, whether the customer files are cloud-hosted or on-premise; the on-premise path needs a local API connector',
      'company file credentials, which MYOB requires in addition to OAuth',
    ],
  } as const

  async health(): Promise<ProviderHealth> {
    return { status: 'blocked', ...MyobProvider.BLOCKED }
  }

  async pushInvoice(): Promise<PushResult> {
    throw new IntegrationBlockedError(MyobProvider.BLOCKED)
  }

  async pushPayment(): Promise<PushResult> {
    throw new IntegrationBlockedError(MyobProvider.BLOCKED)
  }

  async voidInvoice(): Promise<void> {
    throw new IntegrationBlockedError(MyobProvider.BLOCKED)
  }
}

/**
 * A test double. Not a simulation of any real package.
 *
 * It exists so the code that *calls* an accounting provider can be written and
 * tested now — the retry behaviour, the storing of external ids, what happens
 * when a push fails — without pretending to know how Xero replies. Anything it
 * does that a real provider also does is a coincidence, and it is named so
 * that nobody mistakes it for a client.
 */
export class InMemoryAccountingProvider implements AccountingProvider {
  readonly id = 'in-memory'

  readonly invoices = new Map<string, AccountingInvoice>()
  readonly payments = new Map<string, AccountingPayment>()
  readonly voided = new Map<string, string>()

  /** Set to make the next call throw, for testing a caller's failure path. */
  failNext: Error | null = null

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

  async pushInvoice(invoice: AccountingInvoice): Promise<PushResult> {
    this.check()
    // Idempotent on our id, which is what the interface promises. A caller
    // testing its retry path against a double that raised a second document
    // would be testing the double.
    this.invoices.set(invoice.invoiceId, invoice)
    return { externalId: `mem-inv-${invoice.invoiceId}` }
  }

  async pushPayment(payment: AccountingPayment): Promise<PushResult> {
    this.check()
    if (!this.invoices.has(payment.invoiceId)) {
      // Real packages refuse this too: a payment needs a document to settle.
      throw new Error(`No invoice ${payment.invoiceId} has been pushed`)
    }
    this.payments.set(payment.paymentId, payment)
    return { externalId: `mem-pay-${payment.paymentId}` }
  }

  async voidInvoice(invoiceId: string, reason: string): Promise<void> {
    this.check()
    if (!this.invoices.has(invoiceId)) {
      throw new Error(`No invoice ${invoiceId} has been pushed`)
    }
    this.voided.set(invoiceId, reason)
  }
}
