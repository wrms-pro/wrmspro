<p align="center">
  <img src="assets/logo/wrms_app_logo.png" alt="WRMS Pro" width="420">
</p>

<p align="center">
  <strong>Workshop and service management for automotive businesses.</strong>
  <br>
  Customers, vehicles, work orders, quotes, invoicing and inventory in one place.
</p>

<p align="center">
  <a href="LICENSE"><img alt="Licence: proprietary" src="https://img.shields.io/badge/licence-proprietary-b32424"></a>
  <img alt="Status: pre-release" src="https://img.shields.io/badge/status-pre--release-orange">
  <img alt="Vitest: 4055" src="https://img.shields.io/badge/vitest-4055%20passing-2e7d32">
  <img alt="Playwright: 112" src="https://img.shields.io/badge/playwright-112%20passing-2e7d32">
  <img alt="RLS: 88/88" src="https://img.shields.io/badge/RLS-88%2F88%20isolated-2e7d32">
</p>

---

> [!IMPORTANT]
> **This is proprietary software. No licence to use it is granted by access to this
> repository.** WRMS Pro is a commercial hosted product owned by Origo One. Reading this
> code is not permission to run, copy, modify or deploy it. See [LICENSE](LICENSE).

---

## What it is

WRMS Pro is a multi-tenant platform for running an automotive workshop: booking work in,
tracking it through the shop, and billing it out. It is delivered as a hosted service —
it is not distributed, and there is no self-hosted edition.

**What it covers today**

| | |
|---|---|
| **Front of house** | customers, sequential customer numbers, vehicles, bookings, a work board |
| **The job** | service records, custom statuses & stages, technician time, inspections with shareable reports, vehicle condition maps |
| **Workshop tools** | customizable keyboard shortcuts (Alt+G sequences, single-letter toggles, re-bindable keys), equipment register & calibration alerts, operating hours & AU public holidays |
| **Money** | quotes, invoices, payments, Stripe billing, ACL statutory warranty tracking, integer-cent arithmetic throughout |
| **Stock** | inventory, stock movements, suppliers, purchase orders |
| **Tyres** | tyre hotel — warehouses, sets, measurements, movements, treatments |
| **Blog & content** | blog module with TipTap rich-text editor, HTML sanitizer, Draft/Scheduled/Published statuses, public `/blog` & `/blog/[slug]`, RSS feed, and scheduled auto-publish cron; strict Blogger role isolation (HTTP 403 on all non-blog API routes) |
| **Platform** | Company settings (tenant logo upload with SVG sanitization, slogan, custom/locale ABN org number labels, flow-through PDF headers), fully populated Australian live demo with fail-closed reset safety, organisations, roles (Owner, Super Admin, Admin, scoped Blogger role), instant live demo bypass, audit logs, webhooks, 12 locales, PWA + offline |

## Status

**Phase 1 of a 9-phase commercialisation programme.** The tenancy model, the row-level
security that enforces it, and the CI gates that keep it honest are in place.

What is genuinely proven:

- **4,049 tests across 297 files**, green (Vitest unit & integration battery, 8 skipped intentionally)
- **112 Playwright E2E browser tests**, green across Chromium & Mobile Chrome (56 desktop Chromium + 56 mobile Chrome Pixel 7: true money lifecycle, parity specs, core money, integrations, use-cases, and trial specs with real HMAC-SHA256 authenticated sessions)
- **Row-level security verified against real Postgres** — 88/88 tenant tables verified with FORCE RLS (`npm run check:full-isolation`), fail-closed uncontexted access, and 18/18 isolation tests passing (`npm run verify:rls`)
- **101 total database tables reconciled in `docs/rls-table-ledger.md`** (58 direct tenant + 4 dual-arm/credential + 26 cascade child with parent `EXISTS` RLS + 13 platform/exempt tables)
- **64 Prisma migrations apply cleanly** in strict sequence with zero schema drift
- **Real DB concurrency proven** — parallel monotonic customer reference sequences (`CUST-1001`..`CUST-1010` in Org Alpha and Org Beta, zero collisions), row-locked monotonic odometer contention, and token-scoped handoffs under RLS
- **Backup and restore drilled** — live restoration rehearsal (`executeBackupRestoration`) with SHA-256 integrity checksums
- **Zero RLS outage window cutover rehearsed** — `docs/operations/cutover-runbook-v2.md` drill executed end-to-end on live Postgres
- **The production image builds, boots and serves** — including `/api/health` returning 503 with the database down

What is not:

- **It runs at exactly one instance.** File storage is local disk, rate limiting is an
  in-memory map, and the realtime bus is a per-process emitter. A second task breaks
  uploads, halves the effective rate limit, and silently drops live updates.
- Several integrations await production credentials from the owner — see
  [docs/integrations-blocked.md](docs/integrations-blocked.md) and [APPROVALS_REQUIRED.md](APPROVALS_REQUIRED.md).

[docs/operations/known-limits.md](docs/operations/known-limits.md) is the honest inventory.
Read it before promising anything to a customer.

## Working on it

Requires Node 22, Docker, and a PostgreSQL 16 instance.

```bash
npm ci
cp .env.example .env        # then fill it in — `npm run check:env` tells you what is missing
npx prisma migrate deploy
npm run seed:demo           # realistic data, safe to re-run
npm run dev
```

### The gates

These are not style checks. Each one exists because the class of bug it catches reached
`main` at least once, and each is mutation-tested — a deliberately planted violation must
fail it, or the gate is decoration.

```bash
npm run check:tenancy           # every query declares a tenant
npm run check:tenant-escape     # no raw db access bypassing withTenant
npm run check:network-in-tx     # no HTTP calls inside a transaction
npm run check:queries           # no unbounded findMany
npm run check:deps              # runtime pins match package.json
npm run verify:rls              # RLS actually isolates tenants (needs a database)
npm run reconcile:money         # stored totals match their components
```

`npm test`, `npm run typecheck` and `npm run check` are the usual three.

## Documentation

Design decisions live in [`docs/adr/`](docs/adr/README.md) — read
[ADR-001 (multi-tenancy)](docs/adr/ADR-001-multi-tenancy.md) and
[ADR-013 (tenant scoping at call sites)](docs/adr/ADR-013-tenant-scoping-at-call-sites.md)
before writing a query, and [ADR-010 (monetary representation)](docs/adr/ADR-010-monetary-representation.md)
before touching money.

| | |
|---|---|
| [Known limits](docs/operations/known-limits.md) | what does not work yet, and why |
| [Verifying the gates](docs/operations/verifying-the-gates.md) | how to prove a gate still catches things |
| [Deploying Phase 1](docs/operations/deploying-phase-1.md) | the runbook |
| [AWS / Terraform](infra/terraform/README.md) | target infrastructure, cost, and the single-instance constraint |
| [Backup and restore](docs/backup-restore.md) | the drill, and its results |
| [Third-party software](docs/legal/third-party-software.md) | dependency licence inventory |

## Licence

**Proprietary. Copyright (c) 2026 Origo One. All rights reserved.** See [LICENSE](LICENSE).

Third-party components remain under their own licences, and some of those require notices
to be retained — [docs/legal/third-party-software.md](docs/legal/third-party-software.md)
lists which, and where.
