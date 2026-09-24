# WRMS Pro — UI/UX Audit

Date: 2026-09-24. Method: flows exercised in a browser against a local
production build (desktop viewport and 1280×800), plus code review.
The design reference is `/DESIGN.md`.

The UX/UI skills named in the brief (`ux-ui-agent-skills`, `taste-skill`,
`awesome-design-md`) are **not installed** in this environment. No design
"gate" is claimed to have passed.

## Changes made (evidence-driven, identity preserved)

| Area | Problem (observed) | Change |
|---|---|---|
| Verify-email page | "We sent a verification link to **.**" (blank); resend reported success on failure | Shows the address (or asks for it); real errors in a `role="alert"` box; "Back to sign in" when not signed in |
| Sign-in | Unverified accounts got a bare "not verified" | Explains a new link was sent + link to resend |
| Account → email change | Save button spun forever after any failure; no re-auth | `finally` reset; "Current password" field appears only when the email changes, with a hint |
| Work Board job popover | Editing hidden behind secondary "View Details"; unassign styled as delete | Primary **Edit job** (pencil); outline **Remove from board** |
| Inventory part form | No supplier field at all | Supplier picker; suppliers page row action "Add part from this supplier" preselects it |
| New inspection | Silently disabled button with no templates / failed vehicle load | Explanatory messages |
| "Read more" / docs / changelog links | Opened 404 pages | Hidden until the destination is published |
| Upgrade page | Large plan labelled "Enterprise" | Uses the plan's real name |
| URL fields | `www.abc.com` rejected with a generic browser message | Accepted and normalised; precise message for invalid input |
| Motion | No reduced-motion support | Global `prefers-reduced-motion` rule |

All new strings are translated into all 12 locales (parity test passes).

## Findings not changed (need a decision or a larger pass)

- **Work Board complexity (issue 15):** simplifying lanes/views needs observation of real workshop use; not redesigned blind.
- Auth pages use decorative glass + blur blobs and a superlative claim; recommend removing blur from app surfaces (performance on low-end phones) and settling the "self-hosted" claim.
- Password policy: one rule for sign-up, reset and change, enforced by the server. The sign-up error showed a raw key before (`errors.passwordComplexity` was missing in every locale) — added in 12 locales.
- Mobile: Lighthouse mobile run on `/` and `/dashboard` (both 100 accessibility). Full phone walkthrough of every flow not done.

## Accessibility — Lighthouse (axe), local production build

| Page | Device | Before | After |
|---|---|---:|---:|
| `/` | mobile | 95 (contrast ×4, no `<main>`) | **100** |
| `/auth/sign-in` | mobile | 100 | 100 |
| `/dashboard` | desktop / mobile | 100 | **100 / 100** |
| `/customers` | desktop | 92 (unnamed combobox, header contrast, cells without headers) | **100** |
| `/vehicles/[id]` | desktop | 92 (unnamed buttons, tab + badge contrast) | **100** |
| `/inventory` | desktop | 95 (unnamed filter) | **100** |
| `/work-board` | desktop | 100 | 100 |
| `/settings/team` | desktop | 95 (unnamed role selects) | **100** |
| `/audit-log` | desktop | not audited before | **100** |
| `/settings/localization` | desktop | 93 (unnamed pickers, heading order) | **100** |

Fixed in shared pieces so every screen benefits: `TableHead` colour, `TabsTrigger` inactive colour, light-theme `--muted-foreground` / `--warning` tokens (measured 4.45 and 4.37:1, now above 4.5), `TableActionsHead` for 14 row-action columns, labelled page-size/filter selects and photo buttons, `<main>` landmarks on `/`, `/privacy`, `/terms`, 7 faded text labels.
Not done: manual screen-reader pass, keyboard-only walkthrough of every dialog, second browser engine.

## Follow-up (third pass)

- **Every dropdown in the app now has an accessible name:** 58 of 78 `SelectTrigger`s had none (a combobox is named by its label, not its value). 31 visible labels were connected (`htmlFor`/`id`, which also makes clicking the label focus the control); 27 got a translated `aria-label`. The 11 searchable popover pickers were named too. A test fails if an unnamed one is added.
- Settings card titles are `<h2>` (were `<h3>` directly under the page `<h1>`), fixing heading order on every settings page.
- Sign-up password hint now states the real rule (was "Must be at least 8 characters") in 12 locales.
- Supplier website field placeholder is `www.example.com` (was `https://`, which suggested the prefix was required).
- Invitation sign-up flow verified end to end in a fresh browser: invite → email → sign up → verify → "Join Hire Car Marketplace" → dashboard; DB: verified member, invitation accepted.
