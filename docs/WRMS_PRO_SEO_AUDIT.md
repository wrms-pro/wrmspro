# WRMS Pro — SEO / GEO Audit

Date: 2026-09-24. Data: live `https://www.wrmspro.com.au` via read-only GETs,
plus the codebase.

**Data sources not available in this environment:** Google Search Console,
DataForSEO, Ahrefs, AI-visibility tooling, and the `claude-seo` /
`marketingskills` skills are not installed or connected. **No rankings, search
volumes, CTR, backlinks, traffic or AI-citation figures are reported, because
none were measured.**

## Technical baseline (measured)

| Check | Result |
|---|---|
| robots.txt | Present. Disallows `/auth/`, `/share/invoice/`, `/share/status-report/`, private file/API paths. Declares sitemap. PASS |
| sitemap.xml | 7 URLs: `/`, `/pricing`, `/blog`, `/contact`, `/terms`, `/privacy`, 1 blog post. All return 200. PASS |
| Status codes | All internal links from `/`, `/pricing`, `/blog`, `/contact` return 200. Apex `wrmspro.com.au` → 302 → www. |
| Canonicals | Present and self-referential on every public page checked. PASS |
| Titles / descriptions | Unique per page, descriptive. PASS |
| Headings | Exactly one `<h1>` per page checked. PASS |
| Structured data | `/`: Organization, WebSite, SoftwareApplication, FAQPage (8 Q&A). `/blog`: BreadcrumbList. Post: BlogPosting, BreadcrumbList, WebPage. **No Review/AggregateRating** (nothing fabricated). PASS |
| hreflang | None — correct: one marketing locale. |
| Language | Was `lang="en"`, OpenGraph `en_US` → **fixed** to `en-AU` / `en_AU` (Australia-first). |
| Caching | Marketing pages served through CloudFront with `s-maxage` (existing). Cold Lambda observed: `/pricing` 5.9 s first hit. |
| Homepage weight | 298 KB HTML. Worth trimming; not changed in this pass. |

## Content accuracy (GEO/AEO: entity consistency)

| Finding | Evidence | Action |
|---|---|---|
| **"Self-hosted" is marketed** on the homepage ("Managed cloud or fully self-hosted — your call", a Self-hosted section, FAQ answer), in the contact page description and in default metadata ("Self-hosted workshop management platform"), while the repository README states "there is no self-hosted edition". Answer engines extract exactly this kind of claim. | `src/app/(public)/page.tsx`, `src/app/(public)/contact/layout.tsx`, `src/app/layout.tsx`, `README.md` | **Not changed — business decision.** Decide whether self-hosting is offered, then make every surface agree. |
| Sign-in / sign-up panels: "The most powerful self-hosted workshop management platform" — unverifiable superlative plus the same claim. | `messages/*/auth.json` `panelBody` | Not changed (same decision). |
| Pricing is consistent across every surface and now comes from one module (`src/lib/pricing.ts`). | tests | Fixed / locked. |

## Recommendations (no fabricated data; to be validated with real GSC/keyword data)

1. Connect Google Search Console and record a baseline of queries, pages, and countries before creating content.
2. Pricing page: state the currency (AUD?) and whether prices include GST — the page currently shows only "$85". Once stated, add `SoftwareApplication` `offers` for the four locked plans. Not added now: structured data must not assert a currency the page does not show.
3. Topic clusters to validate against real demand (AU first): workshop management software, mechanic software, workshop invoicing / tax invoices (GST), job cards and work orders, workshop scheduling, parts and inventory. The existing blog post is the right shape — practical and Australian.
4. International: stay on one domain; add locale sub-paths (`/en-nz/`, `/en-gb/`) with hreflang + x-default **only** when there is genuinely localised content (currency, tax terms, rego vs MOT). Do not translate-and-duplicate.
5. Do not create city/suburb page families without demand data.
