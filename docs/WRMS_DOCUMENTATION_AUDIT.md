# WRMS Pro — Documentation Audit and Integration Report

| | |
|---|---|
| Date | 27 September 2026 |
| Documentation version | v1.1 (first published version) |
| Product baseline | `wrms-pro/wrmspro` `main` @ `8d319c7`, the live site `www.wrmspro.com.au`, and the running application |
| Previous baseline | Standalone review build v1.0 (`wrms documentation/wrmspro-documentation`), product @ `764fae6`, 25 September 2026 |

## 1. What was inspected

1. **Existing documentation** — the standalone Fumadocs project: 101 MDX pages, feature inventory, source-of-truth register (24 items), screenshot plan (45 placeholders, 0 captured), QA and integration plans.
2. **Recent product changes** — 24 commits since the docs baseline (`git log 764fae6..main`): customer portal, public and reminder booking, timesheets and time clock, job activity alerts, editable email templates, Apps & API catalogue, tax components, technician efficiency, annual billing, explicit member roles, Australian defaults, billing and admin fixes.
3. **The running application** — a local build with an Australian demo workshop, signed in as an owner (staff app) and as a customer (portal). Every documented screen that could be reached was opened.
4. **The live website** — public pages, pricing, contact details and security headers.

## 2. Architecture decision

The documentation now lives **inside the WRMS Pro app**, served at `https://www.wrmspro.com.au/docs`:

- **One source:** `content/docs/**` (MDX). The same pages are reached from the public site (header and footer **Docs** links), from **Settings → About** (new Documentation card), and from every in-app **Read more** link.
- **One deployment:** no second host or domain to run. It deploys with the app on Amplify.
- **Rendering:** Fumadocs (`fumadocs-core`, `fumadocs-ui`, `fumadocs-mdx` — the same versions as the review build), in `src/app/(public)/docs` with its own stylesheet, so the app's styles are untouched. Light/dark follows the app's own theme.
- **Search:** `/api/public/docs-search` (rate limited), indexing titles, headings, body text and each page's `keywords`.
- **SEO:** per-page title, description, canonical URL, Open Graph image, JSON-LD (TechArticle + breadcrumbs), all pages in `sitemap.xml`, edge caching like the marketing pages.
- **Old addresses:** the 41 documentation paths the app used to link to redirect permanently to the new pages (`src/features/docs/lib/legacy-redirects.mjs`).

The review build's plan preferred a separate deployment (option A). Integration (option B) was chosen because the brief asks for `/docs` on the product domain from a single source with Admin access, and because it needs no new infrastructure.

## 3. Documentation changes

**New pages:** Customer portal (rewritten from "not available"), Online booking, Timesheets, Email templates, Apps & API (rewritten from Integrations).

**Updated pages:** Subscription and plans, GST and tax, Notifications, Roles and permissions, Access and permissions (troubleshooting), AI assistant, Organisation settings, Account setup, Automated reminders, SMS, Payments, Data import, Invoices, Quote approval, Reports, Webhooks, Webhook events, API endpoints, Support, Changelog, Release notes, Introduction.

**Removed:** "About this review" (review-only page); the Ask WRMS prototype link (not carried over).

**Review wording removed for readers:** the *Verified / Partially verified* badge on every page (still tracked in front matter), the 16 "Pending product confirmation (SOT-…)" boxes (now neutral "Good to know" notes, or rewritten with confirmed facts), "client review" wording, and the local-only "was this helpful" vote (replaced by a support contact box).

**Screenshots:** 39 real screenshots placed next to the steps they illustrate, 24 still to capture — see `docs/WRMS_SCREENSHOT_PLAN.md`. Pages without a screenshot read correctly without one; placeholders never show on the live site.

## 4. Product bugs found during the audit, and fixed

| # | Bug | Fix |
|---|---|---|
| 1 | The docs build plugin transformed every `.json` file in the app, which sent every customer-portal sign-in page to a 404. Caused by the integration itself; caught before release. | Its loaders are limited to `content/docs` (`next.config.ts`, `scopeDocsLoaders`). |
| 2 | Customer portal showed odometers in **miles** for workshops set to kilometres. | Uses the workshop's unit setting. |
| 3 | Notes typed on a service request were labelled "internal" but are **shown to the customer** in their portal. | The box now says the note is shown to the customer (12 languages); the docs warn about it. |
| 4 | Online booking existed but **no screen showed the booking link**, and it only worked with the workshop's internal id. | "Online booking link" with copy button in **Settings → Customer Portal**; `/book/` accepts the portal slug. |
| 5 | **Part quantities were invisible** on work orders and quotes at laptop width (the unit label left ~5px for the number). | Wider quantity column, tighter padding. |
| 6 | Stock history showed the raw code **`purchase_order_receipt`** for goods received on a purchase order, and it could not be filtered. | Readable label in 12 languages; added to the filter. |
| 7 | "AI is not enabled" told users to open **Settings → AI**, a menu item that no longer exists. | Points to **Settings → Apps & API** (12 languages). |
| 8 | Work-order list "per page" box was **empty** (default 20 was not an option). | The current page size is always offered. |
| 9 | **Settings → About** showed "Version: development" in production and hid Documentation/Changelog links. | Shows the build (Amplify commit); Documentation card; changelog link. |
| 10 | 19 "Read more" links pointed at old addresses. | All in-app links point at existing pages; a test enforces it. |

## 5. Decisions needed from WRMS Pro (not changed)

| Item | Detail | Recommendation |
|---|---|---|
| Pricing page vs product (SOT-003/004/007) | The pricing page lists **"10¢ per SMS"** (the app sends SMS through the workshop's own Twilio/Vonage/Telnyx account and bills nothing), **"API access" / "Custom API Integrations"** (there is no public REST API; outgoing webhooks exist), and **different features per plan** (every paid plan has the same features in the app). | Align the pricing page with the product, or build what it promises. The docs describe the product as it is. |
| Tax invoices | Invoices are titled **INVOICE**, and the ABN prints as **"GST (Reg 51 …)"**. GST-registered Australian businesses normally need "Tax invoice" and "ABN". | Confirm with an accountant; a title and label option is a small change. |
| Phone country code hint | The portal/SMS country-code hint reads **"e.g. +47"** (Norway). | Change the hint to +61. |
| Page titles | Several settings pages (Alerts, Email templates, Localization, Roles, Inspection reminders, Apps & API) show **"Home"** in the header breadcrumb. | Add them to the page-header title map. |
| Status badge | On the Work Orders list, "Waiting for Parts" overlaps the technician column at 1440px. | Allow the badge to wrap or widen the column. |
| Shared invoice odometer | The shared invoice shows the odometer without km/mi. | Add the unit. |

## 6. Tests and checks run

| Command | Result |
|---|---|
| `npx tsc --noEmit` | Pass |
| `npx biome lint .` | Pass |
| `npx vitest run` | Pass — 243 files, 3,472 tests (includes the new `src/__tests__/docs/docs-links.test.ts`: in-app links, doc cross-links, related-article lists, screenshot files and alt text, legacy redirects, navigation coverage) |
| `check:tenancy`, `check:queries`, `check:network-in-tx`, `check:tenant-escape`, `check:env`, `check:deps` | Pass |
| `npx next build` | Pass — 224 pages generated (120 before), standalone bundle 118 MB |
| Crawl (dev server) | `/`, `/pricing`, `/contact`, `/privacy`, `/terms`, `/blog`, sign-in, sign-up, portal sign-in, `/book/<slug>`, a shared invoice, `/docs` pages → 200; unknown docs page → 404; old docs address → 308 to the new page; sitemap lists 103 docs pages |
| Visual QA | Docs desktop and phone (no horizontal scroll; sidebar, search, table of contents, images load); Settings → About; portal and booking pages; search returns the right page first for "create work order", "gst", "booking" |

## 7. Known limitations

- 24 screenshots still to capture (listed with reasons in the screenshot plan).
- Documentation is in English only; the app is in 12 languages.
- The Ask WRMS prototype was not carried over.
- The demo data used for screenshots lives only in a local test database.
