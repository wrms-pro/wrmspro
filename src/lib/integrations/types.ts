import { AppError } from '@/lib/errors'

/**
 * The shape of an outbound integration, and the boundary around the ones that
 * cannot be written yet.
 *
 * ## Why there are interfaces here and no real providers
 *
 * The roadmap's Phase 6 is Xero, MYOB and Trade Parts Catalogues. None of the three
 * can be implemented from here: there is no API access, no credentials, and no
 * confirmation that public APIs and commercial terms exist at all. Writing
 * something that *looks* like a Xero client against a guessed API would be
 * worse than writing nothing — it would typecheck, it would pass tests written
 * against the same guess, and it would fail the first time it met the real
 * service, having meanwhile been designed into everything above it.
 *
 * So the contracts are here, defined from what this application actually has
 * to send, and each real provider is a named class whose every method refuses
 * with the same error. That refusal is the deliverable: the calling code can
 * be written and tested now, and the day access is granted the work is one
 * class per provider rather than a redesign.
 *
 * The interfaces are deliberately small. They describe what a workshop needs
 * — push an invoice, record a payment, look up a part, order it — not a
 * general-purpose accounting or catalogue abstraction, which would be a guess
 * about three APIs nobody here has seen.
 */

/** Providers this application knows the name of. */
export const ACCOUNTING_PROVIDERS = ['xero', 'myob', 'in-memory'] as const
export const PARTS_PROVIDERS = ['trade-parts', 'in-memory'] as const

export type AccountingProviderId = (typeof ACCOUNTING_PROVIDERS)[number]
export type PartsProviderId = (typeof PARTS_PROVIDERS)[number]

/** What a provider needs before it can be written, in the words of whoever asks. */
export interface BlockedBy {
  /** The provider, as a person would say it. */
  provider: string
  /** Everything still outstanding. Listed, not summarised. */
  missing: readonly string[]
}

/**
 * Thrown by every method of a provider that cannot be implemented yet.
 *
 * A distinct class rather than a generic error, so a caller can tell "this
 * integration does not exist" from "this integration is down" — the first is
 * permanent and a configuration mistake, the second is worth retrying.
 */
export class IntegrationBlockedError extends AppError {
  readonly provider: string
  readonly missing: readonly string[]

  constructor({ provider, missing }: BlockedBy) {
    super(
      'INTEGRATION_ERROR',
      `${provider} is not implemented: BLOCKED BY EXTERNAL DEPENDENCY. ` +
        `Still needed — ${missing.join('; ')}.`
    )
    this.name = 'IntegrationBlockedError'
    this.provider = provider
    this.missing = missing
  }
}

/** Whether a provider is usable, and why not when it is not. */
export type ProviderHealth =
  | { status: 'ready' }
  | { status: 'not-configured'; detail: string }
  | { status: 'blocked'; provider: string; missing: readonly string[] }
