# Phase 6 integrations: what is blocked, and on what

Xero, MYOB and Trade Parts Catalogues are the roadmap's Phase 6. None of the three can
be written yet, and this records exactly why, so the question "can we start
Phase 6" has an answer that does not require reading source.

The contracts exist: `src/lib/integrations/`. Every real provider is a named
class whose methods throw `IntegrationBlockedError`, and there are in-memory
test doubles so the code that *calls* a provider can be built and tested now.
When access arrives, the work is one class per provider — not a redesign.

## Why there is no partial implementation

Writing something that looks like a Xero client against a guessed API would
typecheck, pass tests written against the same guess, and fail the first time
it met the real service — having by then been designed into the invoice flow,
the settings screen and the audit log. A stub that returns
`{ externalId: 'todo' }` is worse than no stub, because it lets a whole feature
be merged against a provider that has never spoken to anyone.

This is the project's Rule 17. The test doubles are not an exception to it:
they are named `InMemory*`, they simulate no real service, and nothing resolves
to them unless a caller asks for them by name.

## Xero

**Blocked on Origo One.** These are ordinary developer-account steps, not
negotiations.

- A Xero developer app, with its client id and secret.
- The OAuth 2.0 authorisation-code flow, which needs a public callback URL —
  so this cannot be completed until there is a hosted environment.
- Confirmation of which API scopes the intended plan allows.
  `accounting.transactions` is the minimum for pushing invoices;
  `accounting.contacts` is needed to create a customer that does not exist yet.
- **A decision, not a credential:** one Xero organisation per workshop, or one
  shared across the platform. This shapes the schema — a per-workshop
  connection needs credentials stored per organisation, a shared one does not —
  and it is a commercial question about who owns the accounting relationship.

## MYOB

**Blocked on Origo One,** with one question that has to be settled first.

- **Which product.** AccountRight and Essentials are different APIs, not
  versions of one. Building for the wrong one is a rewrite, not a port.
- For AccountRight, whether customer files are cloud-hosted or on-premise. The
  on-premise path needs MYOB's local API connector installed on the customer's
  own machine, which is a support burden rather than an integration.
- A developer key and secret.
- Company file credentials, which MYOB requires *in addition to* OAuth — an
  unusual second factor that affects how connections are stored and refreshed.

## Trade Parts Catalogues

**Blocked on Trade Parts Supplier API availability,** and the first item is not a formality.

- **Confirmation that a public or partner API exists at all.** This is not
  established. Everything below assumes an answer nobody here has. Until it is
  answered, Phase 6's parts half cannot be estimated, let alone scheduled.
- Commercial terms. Trade-account API access is typically negotiated rather
  than self-serve, and may carry volume or exclusivity conditions.
- A trade account number and credentials for at least one test account.
- Documentation of the catalogue identifiers, so a returned part can be matched
  to one already in this workshop's inventory. Without a stable identifier,
  ordering through the API creates duplicate inventory rows.
- Whether the API supports ordering or only quoting. Quote-only changes the
  feature from "order parts" to "check price and availability", which is still
  worth having and is a different piece of work.

## What is already built against the contracts

- `AccountingProvider` — push an invoice, record a payment, void a document.
  Money crosses as exact decimal strings, never numbers.
- `PartsProvider` — search a catalogue, place an order. A partly-filled order
  is a result, not a failure, because that is ordinary trade practice.
- Both require idempotency on *our* identifier, because a caller cannot tell a
  lost response from a lost request. For parts that is the difference between
  one delivery and two.
- `integrationHealth()` reports every provider's state without throwing, for a
  settings screen that has to answer "can we invoice through Xero yet".

## What is deliberately not built

No `Integration` model, no credential storage, no outbox. Each would be
designed around assumptions about APIs nobody has seen — per-workshop versus
shared connections, what a refresh token looks like, whether sync is push or
poll. Building them now would mean rebuilding them later, and the roadmap's own
Phase 6 note says the same: it cannot be scoped until access is confirmed.

The outbox in particular is worth having and worth waiting for. Its shape
depends on whether these providers are synchronous or job-based, which is one
of the things the answers above will settle.
