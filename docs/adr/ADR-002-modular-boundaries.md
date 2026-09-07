# ADR-002: Modular boundaries

- **Status:** Accepted
- **Date:** 2026-08-28

## Context

The brief proposed restructuring into `src/modules/*` with a `shared/` layer and explicit domain
boundaries, noting the exact structure was not mandatory.

What is actually there: **36 feature modules under `src/features/`**, each with the same internal
shape — `Actions/`, `Components/`, `Lib/`, `Schema/`. Roughly 180k lines across 954 files. Business
logic sits in `Actions/`, validation in `Schema/`, domain helpers in `Lib/`. Cross-cutting concerns
live in `src/lib/`.

That is already a feature-module architecture. It differs from the proposed layout mainly in
naming (`features/` not `modules/`, `lib/` not `shared/`) and in lacking enforced boundaries
between modules.

## Decision

**Keep `src/features/` as it is. Do not restructure.**

Invest in the things the structure was missing rather than in moving it:

- **Enforced tenancy** at the data-access boundary (ADR-001) — the boundary that actually protects
  something.
- **Shared domain primitives in `src/lib/`**: `Money`, the work-order state machine, labour-time
  arithmetic, booking conflicts, the error taxonomy, storage. These are the pieces that were
  duplicated across features or absent entirely.
- **Collapsing duplication in place**: the discount rule existed at ~9 inline call sites; quote and
  work-order totalling were parallel implementations. Both now have one definition.

`src/lib/` never imports from `src/features/`. That direction is the one boundary worth being strict
about, and it holds today.

## Alternatives considered

**Rename `features/` → `modules/`, `lib/` → `shared/`.** Matches the brief literally. Rejected: it
touches every import in 954 files, produces a diff nobody can review, breaks every open branch, and
changes nothing about how the code behaves. The brief explicitly said the exact structure was not
mandatory; the requirement was modularity, which exists.

**Extract per-module public APIs (`features/x/index.ts`) and forbid deep imports.** Genuinely
valuable — it is what stops a module reaching into another's internals. Deferred rather than
rejected: it is a large mechanical change best done with a lint rule enforcing it, and the more
urgent boundary (tenancy) was unenforced. Worth doing when a second team starts working in parallel.

**Full DDD layering — entities, repositories, application services per domain.** Rejected as
disproportionate for a modular monolith of this size with one team. It would add indirection to
every read without addressing any defect found in the audit.

## Consequences

**Good.** No churn, no broken branches, no review burden. Effort went to defects that mattered:
financial precision, a stored-XSS chain, an authorisation fail-open, tenant enforcement. The
existing convention is consistent enough that new contributors follow it without being told.

**Costs.** Nothing prevents one feature importing another's internals, so coupling can still grow
quietly. Some modules are large — `vehicles/` holds 83 files and owns work orders, invoices *and*
vehicles, because `ServiceRecord` is a god-object playing five roles (job card, booking, invoice,
service history, public share). Splitting that is ADR-territory of its own and is blocked behind
extracting a real `Invoice` entity.

**Follow-ups, in order of value:** extract `Invoice` from `ServiceRecord`; then per-module public
APIs with a lint rule; then reconsider naming, if it still seems to matter.
