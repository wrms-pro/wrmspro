# WRMS Pro — Performance Report

Date: 2026-09-23/24. Every figure below names its source. Nothing is estimated
unless it says "estimate".

## 1. Production topology (the main finding)

| Component | Region | Source |
|---|---|---|
| Amplify SSR compute (app `d3shghjn35n2dr`, WEB_COMPUTE) | **eu-north-1 (Stockholm)** | `aws amplify get-app` |
| RDS Postgres `wrms-pro-db` (db.t3.micro, gp2 20 GB, single-AZ, **publicly accessible**) | **us-east-1 (Virginia)** | `aws rds describe-db-instances` |
| S3 bucket `wrms-pro-assets-*` | us-east-1 (location `None`) | `aws s3api get-bucket-location` |
| CloudFront POP serving the tester's requests from here | MAA (Chennai) | response header `X-Amz-Cf-Pop` |

Every database round trip and every S3 read from the application crosses the
Atlantic. Primary users are in Australia, so a request goes
Australia → CloudFront → Stockholm → Virginia → Stockholm → Australia.

RDS is **not** the bottleneck (CloudWatch, 7 days, 6-hour buckets):
CPU 3–8 %, CPUCreditBalance pinned at 288 (full), ReadLatency < 1 ms average,
DatabaseConnections peak 43, FreeableMemory ≥ 119 MB.

## 2. Production public baseline (read-only, 2026-09-23)

`curl` from this workstation, 3 runs each:

| URL | TTFB run 1 / 2 / 3 | HTML |
|---|---|---|
| `/` | 0.37 / 0.24 / 0.14 s | 298 KB |
| `/pricing` | **5.90** / 0.43 / 0.15 s (cold Lambda) | 67 KB |
| `/auth/sign-in` | 1.75 / 0.56 / 0.57 s | 51 KB |
| `/api/health` | 0.64 / 0.45 / 0.52 s | — |
| `/blog` | 0.49 / 0.60 / 0.13 s | 41 KB |

## 3. Method for the admin-panel investigation

- Production build (`next build`; `next start`) against a local Postgres with the demo seed (20 customers, 42 vehicles, 101 service records).
- **Round trips per page:** Postgres `log_statement=all`, marker queries around one warm request, counted `execute`/`statement` lines.
- **Critical path:** statement timestamps for one request with **100 ms injected round-trip latency** (Toxiproxy 2.9.0, 50 ms each way). 100 ms is a *simulation* of a remote database, not a measurement of Stockholm↔Virginia.
- **TTFB:** `curl` authenticated, 1 warm-up + 5 runs, median reported.

## 4. Findings (DB round trips per navigation, local)

`/dashboard` 95 · `/calendar` 67 · `/work-board` 60 · `/inventory` 50 ·
`/work-orders` 49 · `/inspections` 43 · `/billing` 40 · `/quotes` 39 ·
`/vehicles` 38 · `/settings/company` 33 · `/customers` 32 · `/reports` 31.

Traced critical path of `/customers` at 100 ms RTT (before): ~19 sequential
round trips = 2.0 s:

| t (ms) | step |
|---|---|
| 0 → 112 | better-auth: session → user |
| 226 → 446 | membership → **role → permissions** (Prisma `include` issues each as a separate query, **also for owners, who have no role**) |
| 557 → 887 | tenant settings: BEGIN → set_config → SELECT → COMMIT |
| 998 → 1445 | plan: BEGIN → set_config → subscription → plan → COMMIT |
| 1549 → 1864 | **tire-hotel setting, queued behind the plan lookup** |

## 5. Fixes

| Change | File | Effect on critical path |
|---|---|---|
| Custom role + permissions read only when a custom role exists | `src/lib/cached-session.ts` | −2 round trips for owners/admins on every request |
| Tire-hotel setting read in parallel with the plan lookup | `src/features/tire-hotel/Lib/tireHotelSettings.ts` | −1 transaction wave (~4 RTT) |
| Plan + tire-hotel lookups started as soon as the org is known; layout's settings keys merged into the one settings query | `src/lib/get-layout-data.ts`, `src/app/(authenticated)/layout.tsx` | layout's second settings transaction removed; plan wave overlaps settings wave |
| Broadcast + support flag read alongside the session lookup | `src/app/(authenticated)/layout.tsx` | off the critical path |
| Vehicle page: prediction + AI check moved into the parallel batch; two settings reads merged | `src/app/(authenticated)/vehicles/[id]/page.tsx` | −2 sequential waves |

No index was added: the traces show latency-bound sequential queries, not slow
queries (every statement < 2 ms locally), so an index would not be evidence-based.

## 6. Before / after — admin routes, median TTFB, **100 ms simulated DB RTT**

Production build, same data, same machine.

| Route | Before | After | Change |
|---|---:|---:|---:|
| /dashboard | 1592 | 953 | −40 % |
| /work-board | 2009 | 944 | −53 % |
| /work-orders | 2107 | 1024 | −51 % |
| /customers | 1999 | 966 | −52 % |
| /customers/[id] | 2120 | 1036 | −51 % |
| /vehicles | 2007 | 938 | −53 % |
| /vehicles/[id] | 2573 | **1811** | −30 % |
| /inventory | 2131 | 1055 | −50 % |
| /inventory/suppliers | 2009 | 945 | −53 % |
| /inventory/purchase-orders | 1989 | 941 | −53 % |
| /quotes | 2017 | 934 | −54 % |
| /billing | 2003 | 923 | −54 % |
| /reports | 1967 | 913 | −54 % |
| /calendar | 1550 | 915 | −41 % |
| /inspections | 1987 | 915 | −54 % |
| /settings/company | 2006 | 911 | −55 % |
| /settings/account | 2004 | 912 | −54 % |

Without added latency (local DB), every route is 40–75 ms before and after;
the gain only shows where the DB is remote, which is production.

**Vehicle detail (−30 %):** the page also loaded the workshop's *entire*
customer list (unbounded) and the inspection templates on every view, for two
dialogs most visits never open; both now load when their dialog opens
(2047 → 1811 ms). The rest is ~10 transactions in parallel against a
5-connection pool (`src/lib/db.ts`, `max: 5`), queuing in ~2 waves.
Raising the pool on a db.t3.micro that already peaked at 43 connections is not
safe without RDS Proxy. Follow-up: RDS Proxy.

## 7. Sign-in

At 100 ms RTT a warm sign-in is ~1.0 s (traced: user → account → [scrypt] →
insert session → response; the audit writes run after the response).
Two outliers of 4.0–4.7 s were observed immediately after server restarts and
could not be reproduced on demand — recorded, not explained.

## 8. Login/logout reliability loop (local, browser, real cookies)

20 iterations of sign-in → GET /dashboard → sign-out → GET /dashboard:
iterations 1–10 all correct (200 → dashboard → 200 → redirected to sign-in);
11–20 returned 429 from better-auth's default per-IP rule (3 sign-ins / 10 s)
— the limiter working, not a session fault. **0 cookie/session failures.**

## 9. Media

- By default images and videos are streamed through the Lambda (auth + S3 GetObject + proxy of the body). Range requests work (206 verified). Per-image production latency was not measured.
- **Implemented:** with `STORAGE_SIGNED_REDIRECT=true` the route authorises, then 302s to a presigned URL (1 h, signed on a stable 30-min window so the browser can cache it), so bytes flow S3 → browser and the Lambda only answers a small redirect. Verified against an S3-compatible store (MinIO) on a production build with the flag and `CSP_ENFORCE=true`: authorised → 302 to a signed URL with `Cache-Control: private, max-age=300` and `Referrer-Policy: no-referrer`; the signed response carries the route's Content-Type and inline/attachment decision; the URL is stable within its signing window (browser cache works); signed out → 401 and another org → 403 with no URL issued; a tampered signature → 403 from storage; video byte ranges → 206; in Chromium an image and a 48 s video load from storage with 0 CSP violations. Unit tests: `file-signed-redirect.test.ts` (9).
- Not yet measured in production; the expected effect is removing the Lambda body proxy (one transatlantic read per image) from every image and video request.

## 10. What will actually fix production latency

The code changes halve the round trips on the shared path; the distance per
round trip is infrastructure. In order of impact:

1. **Put compute and database in the same region** (ideally ap-southeast-2 for Australian users; at minimum move Amplify to us-east-1). This is an infrastructure decision for the owner.
2. Set `WRMS_CRON_MODE=external` + EventBridge schedules (`docs/operations/scheduled-jobs.md`) so warm containers stop ticking per-minute jobs against the 5-slot pool. Now possible: `WRMS_CRON_MODE` and `CRON_SECRET` were added to `scripts/generate-env.js`, which is the only path from Amplify console variables to the Lambda runtime.
3. RDS Proxy (connection reuse across Lambda containers; allows a larger pool).
