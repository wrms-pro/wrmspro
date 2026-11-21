<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# WRMS Pro — Agent & Engineering Guidelines

WRMS Pro is an enterprise workshop repair management platform engineered for Australian and international automotive service businesses.
Technology stack: Next.js 16.3 (App Router with Turbopack), React 19.2, TypeScript 5.9, Prisma 7.10 with `@prisma/adapter-pg` over PostgreSQL (RDS PostgreSQL 18.3 in `ap-southeast-2`), better-auth 1.6, next-intl 4.13 across 12 locales, Tailwind CSS 4, shadcn/ui, Biome 2.3, Vitest 4.1, Playwright, Stripe, and AWS S3/SES.

---

## 1. Tenant Isolation & Multi-Tenancy Architecture (ADR-001 & ADR-013)
- **Every tenant-owned model** has an `organizationId` foreign key.
- **Enforcement by Convention and Static Gates**: Multi-tenancy is protected by `npm run check:tenancy` and `npm run check:tenant-escape`.
- **Query Scoping**: Every Prisma query against tenant-owned models MUST carry `{ where: { organizationId } }` or be wrapped within `withTenant(organizationId, async (tx) => { ... })`.
- **No Unscoped Queries**: Direct un-scoped reads on growth models will immediately fail CI.
- **Row-Level Security (RLS)**: Enforced via `prisma/rls_policies.sql` and verified by `npm run verify:rls`.

---

## 2. Authentication & Authorization (ADR-006)
- **better-auth**: Core session management and multi-organization context.
- **Server Actions**: Must be wrapped with `withAuth(async ({ userId, organizationId }) => { ... }, options)`.
- **Role-Based Access Control (RBAC)**: Validated using `requirePermission(organizationId, permission)`. Never rely solely on UI button hiding.
- **Subscription Entitlement**: Mutations must specify `{ requireSubscription: true }` or invoke `requireActiveSubscription(organizationId)`. Expired trials (Day 14+) throw `SubscriptionExpiredError` to prevent unauthorized mutations while preserving read-only historical visibility.

---

## 3. Financial Calculations & Monetary Representation (ADR-010)
- **Strict Integer-Cent Storage**: Monetary values must NEVER be stored as floating-point numbers. Use integer cents or exact Prisma `Decimal` columns.
- **Australian GST (10%)**: Standard GST is calculated as `cents * 0.10` with standard mathematical round-half-up.
- **Formula Invariance**: `subtotalCents + gstCents = totalCents`.
- **Formatting**: Render monetary amounts using `en-AU` currency formatters (`$#,##0.00`) with tabular numerals (`tabular-nums font-mono`).

---

## 4. Workshop Timezones & Localization
- **Workshop-Authoritative Clock**: Store all timestamps in UTC in the database, but ALWAYS render customer-facing appointments, time entries, and service dates in the workshop's configured IANA timezone (default `Australia/Sydney`).
- **Internationalization (next-intl)**: Support all 12 configured locales (`en-AU`, `en-US`, `es`, `fr`, `de`, `it`, `pt`, `nl`, `pl`, `sv`, `no`, `da`). UI strings must use translation keys from `messages/`.

---

## 5. Database Migrations & Data Preservation
- **Additive Migrations Only**: Production database changes must be strictly backward-compatible.
- **Zero Data Destruction**: Never delete organizations, customer records, vehicles, job history, or invoices.
- **Migration Execution**:
  - Development: `npx prisma migrate dev --name <change>`
  - Production: Reviewed migration directories applied via `npx prisma migrate deploy`. Never use `prisma db push` in production.

---

## 6. Audit Logging & Non-Repudiation
- **Security & Mutation Auditing**: High-risk actions (role changes, quote voiding, organization settings updates, subscription tier changes, invoice status modifications) must write to `audit_logs` capturing `userId`, `organizationId`, `action`, `resourceId`, and previous/new state diffs.

---

## 7. Quality Gates & Continuous Verification
Before submitting a pull request, all automated quality gates must be executed and green:
```bash
npm run check:env           # Verify all environment variables against .env.example
npm run check               # Biome formatting and lint check (check:fix auto-formats)
npm run typecheck           # TypeScript typecheck (tsc --noEmit)
npm test                    # Vitest unit & integration test suite (247 files, 3,613 tests)
npm run check:tenancy       # Static verification of tenant scoping across 45 models
npm run check:tenant-escape # Verify no queries escape withTenant transactions
npm run check:network-in-tx # Disallow external network requests inside database transactions
npm run check:queries       # Verify bounds and pagination on growth tables
npm run check:deps          # Dependency vulnerability and version pin verification
npm run build               # Full Next.js production build and route compilation
```

---

## 8. Release Process & Git Discipline
- **Branch Strategy**: Never push directly to `main`. Create structured release branches (e.g. `release/wrmspro-parity-audit`).
- **Pull Request Review**: Include comprehensive release notes, database migration summaries, security review, and verifiable test output.
