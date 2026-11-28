# WRMS Pro — Design System (source of truth)

WRMS Pro is operational workshop software. The design goal is **low cognitive
load and fast task completion**: a service advisor with greasy hands, a phone
and a queue at the counter. Clarity beats decoration everywhere inside the app.

This file records the design language that exists in the code
(`src/app/globals.css`, `src/components/ui/*`), what is inconsistent today, and
the rules for new work.

## Atmosphere

- App: calm, dense, neutral surfaces; one warm red brand accent used for primary actions and focus.
- Marketing site: may be more expressive, but uses the same tokens.
- Light and dark themes are both first-class (`next-themes`).

## Colour roles (tokens, `oklch`)

Always use the semantic token, never a raw colour.

| Token | Role | Light | Dark |
|---|---|---|---|
| `--background` / `--foreground` | page | `0.988 0.003 242` / `0.210 0.020 242` | `0.165 0.018 242` / `0.970 0.006 242` |
| `--card` | raised surfaces | white | `0.217 0.019 242` |
| `--primary` | high-emphasis neutral buttons | `0.270 0.025 85` | `0.970 0.006 242` |
| `--brand` | primary CTAs, focus ring, key accents | `0.531 0.214 28.3` (red) | `0.585 0.215 28.3` |
| `--brand-text` | brand-coloured text (contrast-safe) | `0.470 0.200 28.3` | `0.640 0.208 28.3` |
| `--muted` / `--muted-foreground` | secondary text, subtle fills | | |
| `--destructive` / `--destructive-text` | delete, void, errors | shares the brand hue — pair with an icon and wording, never colour alone | |
| `--success` | paid, verified, completed | `0.480 0.130 155` | `0.760 0.150 155` |
| `--warning` | due, expiring, needs attention | `0.520 0.120 70` | `0.820 0.140 80` |
| `--border`, `--ring` | dividers, focus | | |

**Status colours** (jobs, invoices, inspections): success = paid/done, warning =
attention/due, destructive = overdue/failed/void, muted = draft/inactive. The
status word is always shown; colour only reinforces it.

### Curated Semantic Badge Tokens (WCAG 2.2 AA)
All badges, workflow statuses, and chip indicators must use the curated semantic badge tokens rather than arbitrary raw colors:
- `badge-neutral`: Draft, triage, unassigned, generic neutral indicators (`border-border bg-muted/60 text-foreground`)
- `badge-brand`: High-emphasis operational milestone, brand highlight (`border-brand/30 bg-brand/10 text-brand-text`)
- `badge-info`: Informational, active diagnostic, scheduling in flight (`border-info/30 bg-info/10 text-info`)
- `badge-warning`: Attention required, customer approval pending, parts hold (`border-warning/30 bg-warning/10 text-warning`)
- `badge-success`: Completed, paid, verified, statutory road test passed (`border-success/30 bg-success/10 text-success`)
- `badge-destructive`: Cancelled, failed inspection, voided invoice (`border-destructive/30 bg-destructive/10 text-destructive-text`)

**WCAG 1.4.1 Invariant**: Status text is **ALWAYS** rendered directly beside the indicator dot. Color is never used as the sole conveyor of information.
**WCAG 2.2 AA Contrast Invariant**: Every badge token maintains $\ge 4.5:1$ contrast against its tinted surface in both light and dark themes.

## Typography

- Sans: **Plus Jakarta Sans** (`--font-sans`). Mono: **JetBrains Mono** (numbers in tables, plates, VINs, codes).
- App headings are modest: page title `text-xl`/`text-2xl font-semibold`; section `text-sm font-semibold`. No hero-size headings inside the app.
- Money and quantities: tabular numerals (`tabular-nums`), right-aligned in tables.

## Spacing, radius, elevation

- 4 px grid (Tailwind scale). Page padding `p-4`; card padding `p-4`–`p-6`; form field gap `space-y-2`, between fields `gap-4`.
- Radius: `--radius` 0.5 rem. Use `rounded-md` (controls) and `rounded-lg` (cards). `rounded-xl`+ is for marketing only.
- Elevation: border first, shadow second. App cards use `border` + at most `shadow-sm`.

## Components

- **Buttons:** one primary (brand) action per view/dialog; secondary = `outline`; destructive = `destructive` variant **only** for actions that delete or void data (with a confirmation). An action that merely unassigns or hides is `outline` (e.g. Work Board "Remove from board").
- **Inputs:** always a visible `<Label htmlFor>`; hint text under the field in `text-xs text-muted-foreground`; error text under the field in `text-destructive-text` with `role="alert"`.
- **URL fields:** `type="text" inputMode="url"`, normalised with `normalizeWebsiteUrl` (accepts `www.example.com`, stores `https://…`).
- **Tables:** sticky header, right-aligned numbers, row actions in a `…` menu with an `aria-label`, empty state row spanning all columns.
- **Dialogs:** title states the task; primary action bottom-right; Cancel always present; focus trapped; Escape closes.
- **Toasts (sonner):** confirmations and non-blocking errors. Never the only place a form error appears.

## States (every async action has all four)

| State | Pattern |
|---|---|
| Loading | Button disabled + inline `Loader2` spinner; skeletons for page regions. Reset in `finally`, never after the try. |
| Empty | One sentence saying what belongs here + the action that creates it. |
| Error | What failed + what to do next, in plain words. No "Something went wrong" when the cause is known. |
| Success | Toast, and the UI reflects the new data (refresh/revalidate). |

A disabled button must have visible text explaining why (e.g. "There are no inspection templates yet…").

## Motion

- Functional only: opacity/transform, ≤ 200 ms.
- `prefers-reduced-motion: reduce` disables animation and transitions globally (`globals.css`).
- No decorative blur blobs, hover lifts or pulses inside the app.

## Accessibility (WCAG 2.2 AA target)

- Visible focus ring (`--ring`) on every interactive element.
- Touch targets ≥ 44×44 px on mobile.
- Icon-only buttons have `aria-label`.
- Error/status messages use `role="alert"` / `role="status"`.
- Contrast: use `*-text` tokens for coloured text, not the fill tokens.
- `<html lang>` is `en-AU` for English.

## Responsive

- Mobile first; app shell collapses the sidebar into the bottom nav under `md`.
- Dialogs become full-width sheets on small screens; tables scroll horizontally inside their card, never the page.

## Known inconsistencies (debt, measured 2026-09-24)

- Glass/backdrop-blur is used in 46 components; blur-3xl decorative blobs in 20 places (mostly auth + marketing). Remove from app surfaces over time.
- `rounded-2xl`/`rounded-3xl` appear 50 times; app surfaces should converge on `rounded-lg`.
- Copy on auth panels contains a claim ("the most powerful self-hosted…") that needs a business decision.

## Do / Don't

- **Do** show the status word next to a status colour.
- **Do** keep one primary action per screen.
- **Don't** style non-destructive actions as destructive.
- **Don't** add animation to data-dense screens.
- **Don't** hard-code prices; read `src/lib/pricing.ts`.
