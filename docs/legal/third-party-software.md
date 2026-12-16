# Third-party software inventory

**Generated:** 2026-08-28 · **Method:** licence metadata read from every installed package plus
`package-lock.json`, cross-checked against each package's own `LICENSE` file where the metadata
was absent or ambiguous.

**This is an engineering inventory, not legal advice.** It records what is present and what each
licence asks for, so that counsel can review the items flagged below rather than the whole tree.

---

## 1. Summary

**1,163 packages, 25 distinct licence expressions.** The tree is overwhelmingly permissive:

| Licence | Packages | Obligation in practice |
|---|---:|---|
| MIT | 927 | Preserve copyright + licence text |
| Apache-2.0 | 122 | Preserve notices; patent grant; state changes |
| ISC | 61 | Preserve copyright + licence text |
| BSD-3-Clause / BSD-2-Clause | 20 | Preserve copyright; no endorsement (3-clause) |
| BlueOak-1.0.0, MIT-0, 0BSD, Unlicense, CC0-1.0 | 14 | Effectively none |
| **Copyleft or attribution-specific** | **8** | **See §3** |

**About 96% is MIT / Apache-2.0 / ISC / BSD.** Nothing in the tree is AGPL, SSPL or BUSL — the
licences that would genuinely conflict with a commercial hosted product.

---

## 2. The application's own licence

`LICENSE` at the repository root is a **proprietary, all-rights-reserved licence**. Origo One
owns the copyright in this codebase outright: all 236 commits are its own work, and the
earlier name that appears in drafting-era commits was a working title, not a third-party upstream.
No inbound licence therefore constrains what Origo One may do with its own code.

It previously carried an unfilled Elastic License 2.0 template, adopted during drafting. That was
replaced because ELv2 is *source-available* — it grants everyone the right to use, copy, modify and
redistribute, minus three carve-outs — which is close to the opposite of what a commercial hosted
product wants.

**This changes nothing below.** A proprietary licence governs Origo One's own code and cannot alter
the terms on which third-party components are provided. The obligations in sections 3 and 4 —
attribution, notice retention, the SIL OFL text shipping with the fonts — are owed to those
projects and survive any licence chosen here. Removing them would be an infringement of *their*
rights, not an exercise of ours.

Two practical notes that still follow:

- The licence-key gate is real code (`src/lib/features.ts` → `brandingRemoved`,
  `customPlatformName`), fed by `src/lib/cron/check-licenses.ts` calling
  `wrms-pro.com/api/license/validate`. It is now a *product* mechanism for gating paid tiers
  rather than a licence-compliance one, and Origo One is free to change it.
- **UNKNOWN — REQUIRES VERIFICATION:** whether production is expected to keep reaching
  `wrms-pro.com` at runtime. An outbound dependency in the licence-check path is worth an
  explicit availability decision regardless of the legal position.

---

## 3. Items needing review

Each of these is in the **production** dependency tree.

### 3.1 LGPL-3.0-or-later — `@img/sharp-libvips-*` (prebuilt libvips binaries)

The most significant item. `sharp` itself is Apache-2.0; the platform-specific **libvips binaries
it downloads are LGPL-3.0-or-later**, one per architecture, all optional dependencies.

It is not removable: `sharp` is a direct dependency and Next.js uses it to optimise `next/image`,
which appears at 11 call sites. It is never imported directly in application code, so a search for
`from 'sharp'` finds nothing — worth knowing before anyone concludes it is unused and deletes it.

The obligations turn on **whether the software is distributed**:

- **Hosted SaaS (the intended model):** running LGPL software on your own servers is use, not
  distribution. The reciprocal obligations do not trigger.
- **Distributing a container image or a self-hosted build:** distribution obligations apply —
  notably that recipients can replace the LGPL component (relinking). sharp loads libvips as a
  separate native binary rather than statically linking it into proprietary code, which is the
  arrangement LGPL is designed to accommodate.

**Action:** confirm with counsel which model applies. If images are ever distributed, include the
libvips licence text and source offer.

### 3.2 Dual-licensed — elect the permissive option and record it

| Package | Expression | Election |
|---|---|---|
| `jszip` | `MIT OR GPL-3.0-or-later` | **MIT** |
| `dompurify` | `MPL-2.0 OR Apache-2.0` | **Apache-2.0** |

Both are "or" expressions, so the choice is ours. **Recording the election matters** — an
unrecorded dual licence gets read as its most restrictive half by the next person to audit this.

### 3.3 Weak / file-level copyleft — no action while unmodified

| Package | Licence | Position |
|---|---|---|
| `lightningcss`, `lightningcss-win32-x64-msvc` | MPL-2.0 | File-level copyleft. Obligations arise only if we modify *their* source files. Using the library does not trigger them. |
| `elkjs` | EPL-2.0 | Weak copyleft, same reasoning. |

**Action:** none, provided neither is forked or patched. If either is ever vendored and edited, the
modified files must be published.

### 3.4 CC-BY-4.0 — `caniuse-lite`

Build-time browser-compatibility data pulled in by the toolchain. **CC-BY requires attribution**,
which is cheap to satisfy and easy to forget. Listing it here is the attribution.

### 3.5 Resolved on inspection — `seq-queue`

Reported as `UNKNOWN` because its `package.json` carries no `license` field. Its `LICENSE` file is
**MIT** (Netease / pomelo contributors). **No risk.**

Kept in this document as the worked example of why metadata alone is not an audit: a scanner would
have flagged this as unknown-licence, and a scanner alone would never have cleared it.

It arrives via `mysql2`, an optional peer of both `better-auth` and `prisma` — a MySQL driver in a
Postgres application, present because those libraries support several databases. MIT, unused at
runtime, not a concern.

---

## 4. Fonts, icons and images

### 4.1 ✅ Roboto — version identified, notice and licence text now shipped

Four font binaries ship in the repository:

```
src/assets/fonts/Roboto-Bold.ttf      public/fonts/Roboto-Bold.ttf
src/assets/fonts/Roboto-Regular.ttf   public/fonts/Roboto-Regular.ttf
```

The two copies are byte-identical pairs (`sha256` prefixes `dece7c71bbe61710` for Regular,
`35757eaa996b3359` for Bold) and both are live, for different documents:

- `src/assets/fonts/` is read at runtime and **embedded as base64 data URIs into invoice PDFs**
  (`features/vehicles/Components/invoice-pdf/fonts.ts`).
- `public/fonts/` is **served over HTTP** and referenced by URL from report PDFs
  (`features/reports/Components/ReportPDF.tsx`).

**Which release these are is no longer unknown.** An earlier revision of this document said the
binaries carried no accompanying metadata. That was wrong: a TrueType file carries a `name` table,
and the licence fields are part of the format. Read directly from all four files:

| `name` ID | Field | Value |
|---|---|---|
| 0 | Copyright | `Copyright 2011 The Roboto Project Authors (https://github.com/googlefonts/roboto-classic)` |
| 3 | Unique ID | `3.015;GOOG;Roboto-Regular` / `3.015;GOOG;Roboto-Bold` |
| 5 | Version | `Version 3.015; 2026` |
| 14 | Licence URL | `https://openfontlicense.org` |

Name ID 13 (licence description) is absent, so the licence *text* is not embedded — only the URL.

**These are Roboto 3.015 under the SIL Open Font License 1.1**, from the `roboto-classic` project,
not the Apache-2.0 releases. Anyone can re-check this in a minute by reading the `name` table of
the files in this repository; the identification does not rest on judgement.

**What is still open is the notice, and only the notice.** OFL-1.1 permits bundling and
redistribution with commercial software, and permits embedding in documents — so the invoice-PDF
path is not the problem. The problem is `public/fonts/`, which serves the font *files themselves*
over HTTP. That is redistribution of the Font Software, and OFL-1.1 requires the copyright notice
and licence to travel with it. Nothing accompanies them today.

**Partly closed.** `public/fonts/OFL-NOTICE.md` now ships beside the fonts and carries the
attribution the licence requires -- the copyright line, the family, the version and the licence
URL, each read out of the binaries rather than copied from a website, plus the SHA-256 of each
file so a swap is visible. `src/__tests__/legal/bundled-font-licence.test.ts` discovers the font
files on every run rather than working from a list, so a typeface added tomorrow fails the build
until it is recorded, and it rejects an `OFL.txt` that is not the real text.

**Closed.** `public/fonts/OFL.txt` is the SIL Open Font License 1.1, fetched from the address
the binaries give in name ID 14, with the licence body byte-for-byte as published and the
template's placeholder copyright block replaced by the line the fonts declare. One copy covers
all four files. The gate rejects a truncated or substituted document, so it cannot rot into a
file that merely has the right name.

Still worth a reviewer's eye, and not something a test can answer:

This was not done here because it needs the licence text from its canonical source, and this work
was carried out without network access. Writing an approximation of a licence from memory would be
worse than leaving the gap recorded: a notice that misstates its own terms is not a notice. The
text is the one at the URL in the font's own metadata.

3. Have a reviewer confirm the obligations above against the actual OFL-1.1 wording. The licence
   identification is a fact read out of the files; the summary of what it requires is not legal
   advice.

### 4.2 Icons

`lucide-react` — **ISC**. Permissive; preserve the copyright notice. No per-icon attribution.

### 4.3 Brand assets

`assets/logo/wrms_app_logo*.png` and `public/wrms_app_logo.png` are **WRMS Pro
trademarks**, not open-source assets. ELv2 grants no trademark rights, and its default terms
prohibit altering or obscuring licensing notices. Their replacement under the Origo One brand is
governed by the commercial agreement (§2), not by this inventory.

---

## 5. Actions

| # | Action | Owner | Blocking release? |
|---|---|---|---|
| 1 | ~~Add the OFL-1.1 text beside the fonts~~ — done: `public/fonts/OFL.txt` + `OFL-NOTICE.md`, gated by a test | Engineering | No longer |
| 2 | Confirm the libvips/LGPL position for the chosen distribution model | Counsel | Only if images are distributed |
| 3 | Record the `jszip` → MIT and `dompurify` → Apache-2.0 elections | Counsel | No |
| 4 | Confirm whether production keeps calling `wrms-pro.com` for licence checks | Origo One | No — an outage no longer revokes a licence, but the dependency remains |
| 5 | Regenerate this inventory on any dependency change | CI | No |

## 6. Upstream TorqVoice ELv2 Port Attribution (Dec 2026)

WRMS Pro selectively ports fixes and workflow enhancements from upstream
[TorqVoice](https://github.com/Torqvoice/torqvoice) under **Elastic License 2.0 (ELv2)**.
Modified/ported files preserve their upstream attribution headers and replace all
product branding, compliance rules (GST/ABN/ACL), and currency defaults (`AUD`)
with proprietary WRMS Pro branding:

| Upstream PR | Feature / Fix Ported | Files in WRMS Pro |
|---|---|---|
| `#728` | Security overrides (`dompurify@^3.5.1`, `effect@^3.22.1`, `glob@^14.0.6`, `unzipper@^0.12.4`, `minimatch@^11.0.8`) | `package.json`, `package-lock.json` |
| `#714` | "Accept less" partial invoice settlement with exact GST recomputation & lock/cancel guards | `src/features/payments/Lib/acceptLess.ts`, `src/features/payments/Schema/paymentSchema.ts`, `src/features/payments/Actions/acceptLessPayment.ts`, `src/features/vehicles/Components/service-detail/PaymentsSection.tsx`, `src/features/vehicles/Components/service-page/useServiceActions.ts`, `src/features/vehicles/Components/service-page/DetailsLeftColumn.tsx`, `messages/*/service.json`, `messages/*/audit.json` |
| `#729` | Share-view print margin (`@page { margin: 10mm }`) & hidden web chrome (`print:hidden`) | `src/app/globals.css`, `src/app/(public)/share/invoice/[orgId]/[token]/invoice-view.tsx`, `src/app/(public)/share/quote/[orgId]/[token]/quote-view.tsx`, `src/app/(public)/share/inspection/[orgId]/[token]/inspection-view.tsx` |
| `#725` | Supplier block on quotes (ABN/reg/contact by default; bank/ref opt-in) & supplier work-order layout preset | `src/features/quotes/Components/QuotePDF.tsx`, `src/app/api/protected/quotes/[id]/pdf/route.ts`, `src/app/(public)/share/quote/[orgId]/[token]/page.tsx`, `src/app/(public)/share/quote/[orgId]/[token]/quote-view.tsx`, `src/features/settings/Schema/invoiceLayoutSchema.ts` |
| Phase 3 parity (PRs team / portal / workshop / share-links) | Team seat usage & invitation resend (`getMemberSeats`, `resendInvitation`), Customer Portal theme presets (`daylight`/`garage`/`print`/`editorial`/`colour`), accent contrast (`onAccentFor`), opening hours / alerts / messaging / stored tyres visibility toggles, Work Order title template tokens (`WORK_ORDER_TITLE_TOKENS`, `resolveWorkOrderTitle`), and Share Link per-kind expiry rules, listing, per-doc expiry overrides & bulk revocation (`share-expiry.ts`, `share-link.server.ts`, `listShareLinks.server.ts`, `setShareLinkExpiry`, `revokeShareLinks`) | `src/features/team/**`, `src/features/portal/**`, `src/features/vehicles/Lib/workOrderTitle.ts`, `src/lib/share-expiry.ts`, `src/lib/share-link.server.ts`, `src/lib/workshop-datetime.ts`, `src/features/share-links/**`, `src/app/(authenticated)/settings/**`, `src/app/(public)/share/**`, `messages/*/*.json` |
| Phase 2–4 parity (Custom Roles presets, Board-Only Technicians, Integrations Connectors Platform) | Standard role presets & per-module tri-state UI (`standardRoles.ts`, `createStandardRoles.ts`, `roles-settings.tsx`), On-board-only technicians & `"Give them the app"` invite linking (`boardOnlyTechnician.ts`, `acceptInvitation.ts`, `team-settings.tsx`), and Unified Integrations Connectors Platform (`vault.ts`, `oauthPlatform.ts`, `http.ts`, `connections.ts`, `jobs.ts`, `oauth/{start,callback}`, `integration-jobs.ts`, Activity Log viewer, AU catalog extensions & EU/US regional caveats) | `prisma/schema.prisma`, `prisma/migrations/20261216140000_board_technician_and_integrations_platform/*`, `src/features/team/**`, `src/features/integrations/**`, `src/app/api/integrations/[id]/oauth/**`, `src/lib/cron/integration-jobs.ts` |

## 7. Keeping this current

This inventory is a point-in-time snapshot of 1,163 packages and will drift on the next
`npm install`. It should be regenerated whenever dependencies change, and a licence-policy check
(denying AGPL/SSPL/BUSL outright, flagging new copyleft) belongs in CI alongside `npm audit` —
tracked as an open Phase 1 item.
