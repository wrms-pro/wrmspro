import { randomUUID } from 'node:crypto'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { DEMO_ORG_ID, isDemoMode, isDemoOrgOrMode } from '@/lib/demo'
import { logger } from '@/lib/logger'
import { decryptSecret } from '@/lib/secret-crypto'
import {
  ALL_BLOG_AI_KEYS,
  BLOG_AI_KEYS,
  BLOG_CRON_TIMEZONE,
  DEFAULT_BLOG_AI_BASE_URL,
  DEFAULT_BLOG_AI_MODEL,
} from '../Schema/blogAutomationSchema'
import { sanitizeHtml } from './sanitizeHtml'
import { convertInternalLinkPlaceholders } from './blogSeoHelpers'

export { BLOG_CRON_TIMEZONE }

const log = logger.child({ component: 'daily-blog-automation' })

export const WRMS_PRO_ERR_429_OPENAI = 'WRMS_PRO_ERR_429_OPENAI' as const
export const WRMS_PRO_ERR_429_INTERNAL = 'WRMS_PRO_ERR_429_INTERNAL' as const

export const MAX_AI_RETRIES = 3
export const BASE_RETRY_DELAY_MS = 2_000
export const MAX_RATE_LIMIT_WAIT_MS = 65_000
export const BLOG_LOCK_TTL_MS = 5 * 60 * 1000
export const BLOG_MANUAL_COOLDOWN_MS = 15_000

const LOCK_HOLDER_ID = randomUUID()
const activeInProcessLocks = new Set<string>()
const lastManualTriggerAtMs = new Map<string, number>()

export class BlogAutomationError extends Error {
  readonly errorCode: string
  readonly httpStatus: number
  readonly retryAfterMs?: number

  constructor(
    errorCode: string,
    message: string,
    options: { httpStatus?: number; retryAfterMs?: number } = {}
  ) {
    super(message)
    this.name = 'BlogAutomationError'
    this.errorCode = errorCode
    this.httpStatus = options.httpStatus ?? 500
    this.retryAfterMs = options.retryAfterMs
  }
}

export const WRMS_BLOG_AI_SYSTEM_PROMPT = [
  'You are a senior Australian automotive workshop operations editor writing for WRMS Pro (https://www.wrmspro.com.au), a proprietary Australian workshop management software platform.',
  'Maintain a professional, authoritative tone tailored specifically to Australian vehicle owners and independent workshop operators.',
  'Use authentic Australian English spelling and terminology throughout (tyres, labour, servicing, logbook, GST, ABN, rego, 4WD, utes). Never mention competitor software brands.',
  'Naturally incorporate core Australian automotive themes where appropriate: "logbook servicing", "ATO GST invoices", "4WD suspension", "fleet maintenance", and "Digital Vehicle Inspection (DVI)".',
  'Reference Australian Consumer Law (ACL) statutory warranty and consumer guarantee compliance wherever servicing, repairs, parts, or customer rights are discussed.',
  'Enforce this exact output structure and return strict JSON only with keys:',
  '- slug: kebab-case ASCII URL slug (unique, concise).',
  '- title: Catchy H1 Title (max 65 characters) containing a high-intent primary Australian SEO keyword (rendered as the article <h1>).',
  '- description: Compelling Meta Description strictly under 160 characters (120–158 characters) optimised for search click-through.',
  '- readingMinutes: integer between 3 and 6.',
  '- content: Clean semantic HTML using only h2, h3, p, ul, ol, li, strong, em, a tags with 3 to 4 structured <h2> subheadings covering practical actionable advice, ACL/ATO context, WRMS Pro workflows, 2-3 real contextual internal <a href="/use-cases/..." title="..."> anchor links (never bracketed placeholders), and an ending <h2>Frequently Asked Questions</h2> block with 3 concise Q&A pairs formatted as <p><strong>Q:</strong> ...</p><p><strong>A:</strong> ...</p> (40-60 words per answer) for FAQPage JSON-LD.',
].join(' ')

export interface DailyBlogTopic {
  slug: string
  title: string
  description: string
  coverImage: string
  author: string
  readingMinutes: number
  content: string
}

export interface BlogExecutionLogEntry {
  id: string
  timestamp: string
  sydneyDate: string
  status: 'published' | 'skipped' | 'failed'
  trigger: 'cron' | 'manual' | 'retry'
  errorCode?: string | null
  slug?: string | null
  title?: string | null
  reason?: string | null
}

const DAILY_WINDOW_MS = 23 * 60 * 60 * 1000
const MAX_EXECUTION_LOGS = 20

export function getSydneyDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BLOG_CRON_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

const WRMS_BLOG_IMAGE_ASSETS = [
  {
    image: '/images/blog/gst-invoicing.svg',
    keywords: ['gst', 'ato', 'tax', 'invoice', 'lock', 'abn', 'bas'],
  },
  {
    image: '/images/blog/fleet-maintenance.svg',
    keywords: ['fleet', 'commercial', 'ute', 'van', 'preventative', 'service'],
  },
  {
    image: '/images/blog/tyre-hotel.svg',
    keywords: ['tyre', 'tire', 'wheel', 'tread', 'storage', '4wd'],
  },
  {
    image: '/images/blog/shop-supplies.svg',
    keywords: ['shop supplies', 'consumables', 'fee', 'margin', 'quote', 'pricing'],
  },
  {
    image: '/images/blog/ev-hybrid-workshop.svg',
    keywords: ['ev', 'hybrid', 'electric', 'battery', 'isolation', 'brake'],
  },
  {
    image: '/images/blog/workshop-security.svg',
    keywords: ['security', 'passkey', '2fa', 'totp', 'xero', 'session'],
  },
  {
    image: '/images/blog/bay-utilization.svg',
    keywords: ['timesheet', 'labour', 'labor', 'clock', 'bay', 'utilization'],
  },
  {
    image: '/images/blog/dvi-inspections.svg',
    keywords: ['dvi', 'inspection', 'acl', 'warranty', 'photo', 'diagnostic'],
  },
] as const

export function pickBlogAssetForTopic(text: string): string {
  const lower = text.toLowerCase()
  for (const entry of WRMS_BLOG_IMAGE_ASSETS) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      return entry.image
    }
  }
  return '/images/blog/dvi-inspections.svg'
}

export const DAILY_WRMS_BLOG_TOPICS: DailyBlogTopic[] = [
  {
    slug: 'australian-gst-tax-invoices-workshop-checklist',
    title: 'Australian GST Tax Invoices: What Every Mechanical Workshop Must Include',
    description:
      'Avoid ATO compliance headaches with clear ABN formatting, itemized GST breakdowns, and immutable invoice snapshots built into WRMS Pro.',
    coverImage: '/images/blog/gst-invoicing.svg',
    author: 'WRMS Pro Compliance Team',
    readingMinutes: 4,
    content: `<h2>Getting Tax Invoices Right Across Australia</h2>
<p>Every GST-registered automotive workshop in Australia is required by the Australian Taxation Office (ATO) to issue valid tax invoices for taxable sales exceeding $82.50 (including GST). Missing an ABN, blurring GST components, or overwriting finalised job numbers can trigger costly BAS reconciliation delays.</p>
<figure><img src="/images/blog/gst-invoicing.svg" alt="WRMS Pro GST tax invoice audit lock overview" /><figcaption>Itemised parts, labour, capped shop supplies, and immutable paid invoice locks in WRMS Pro.</figcaption></figure>
<h3>Essential Tax Invoice Fields</h3>
<ul>
  <li><strong>Clear Document Title:</strong> Invoices that charge GST should clearly state <em>Tax Invoice</em> rather than a plain statement.</li>
  <li><strong>Workshop Identity &amp; ABN:</strong> Your registered business name and 11-digit Australian Business Number must appear prominently.</li>
  <li><strong>Itemised Parts, Labour &amp; Consumables:</strong> Customers and commercial fleet managers expect separate lines for parts, workshop labour hours, and any shop supplies fee.</li>
  <li><strong>GST Visibility:</strong> Display whether line prices are GST-inclusive or GST-exclusive, alongside the total GST amount payable.</li>
</ul>
<h3>Locking Paid Invoices for Clean Audit Trails</h3>
<p>With WRMS Pro automatic invoice locking, once an invoice is paid in full, line items, taxes, and invoice numbers are sealed while notes and payment receipts remain accessible. Only a workshop owner or administrator can reopen a locked invoice, and every unlock is recorded in the audit log.</p>`,
  },
  {
    slug: 'fleet-preventative-maintenance-kpis-australia',
    title: 'Fleet Preventative Maintenance: Keeping Commercial Vehicles Off the Tow Truck',
    description:
      'How independent workshops win lucrative B2B fleet contracts using digital service histories, odometer triggers, and streamlined GST consolidated billing.',
    coverImage: '/images/blog/fleet-maintenance.svg',
    author: 'WRMS Pro Editorial Team',
    readingMinutes: 5,
    content: `<h2>Why Fleet Accounts Stabilise Workshop Cash Flow</h2>
<p>Local trade utes, courier vans, and municipal vehicles run predictable annual kilometres. Structuring preventative maintenance programs around distance and time intervals turns sporadic breakdown repairs into recurring bay bookings.</p>
<figure><img src="/images/blog/fleet-maintenance.svg" alt="WRMS Pro Australian commercial fleet compliance summary" /><figcaption>Track service intervals across every commercial rego to cut unplanned towing downtime.</figcaption></figure>
<h3>What Fleet Managers Demand from Independent Repairers</h3>
<ul>
  <li><strong>Complete Digital Service History:</strong> Instant visibility into past parts fitted, technician observations, and deferred items across every registration plate.</li>
  <li><strong>Zero-Surprise Shop Supplies &amp; Quote Approvals:</strong> Digital quotes with clear capped shop supplies fees allow fleet coordinators to approve work in one tap.</li>
  <li><strong>Same-Day Invoicing:</strong> Sending GST-compliant tax invoices automatically at vehicle handover speeds up corporate accounts payable cycles.</li>
</ul>`,
  },
  {
    slug: 'tyre-hotel-storage-recurring-revenue-guide',
    title: 'Turning Workshop Loft Space into Profitable Tyre Storage & Changeover Bookings',
    description:
      'Learn how Australian performance and 4WD workshops track customer tyre sets, tread depths, and seasonal changeovers without spreadsheet chaos.',
    coverImage: '/images/blog/tyre-hotel.svg',
    author: 'WRMS Pro Editorial Team',
    readingMinutes: 4,
    content: `<h2>Monetising Customer Wheel &amp; Tyre Storage</h2>
<p>Whether serving track-day enthusiasts with semi-slicks or touring 4WD owners swapping between highway terrain and mud-terrain wheel sets, storage tracking quickly breaks down on clipboards.</p>
<figure><img src="/images/blog/tyre-hotel.svg" alt="WRMS Pro digital tyre hotel rack and tread tracking" /><figcaption>Barcode rack tracking and millimetre tread alerts turn idle loft space into recurring revenue.</figcaption></figure>
<h3>Digital Tyre Hotel Workflow</h3>
<ul>
  <li><strong>Rack &amp; Shelf Mapping:</strong> Assign each wheel set a barcode or shelf ID directly linked to the vehicle profile.</li>
  <li><strong>Tread Depth Safety Alerts:</strong> Record millimetre tread measurements during check-in so worn tyres trigger proactive replacement quotes before refitment.</li>
  <li><strong>One-Click Billing:</strong> Attach storage and prep charges straight onto the customer work order when the vehicle rolls onto the hoist.</li>
</ul>`,
  },
  {
    slug: 'shop-supplies-fee-transparent-workshop-pricing',
    title: 'How to Structure a Transparent Shop Supplies Fee Without Customer Pushback',
    description:
      'Recover brake cleaner, rags, zip-ties, and environmental disposal costs fairly using capped percentage shop fees on work orders and quotes.',
    coverImage: '/images/blog/shop-supplies.svg',
    author: 'WRMS Pro Editorial Team',
    readingMinutes: 4,
    content: `<h2>Stopping Silent Margin Erosion in Service Bays</h2>
<p>Every oil change and brake overhaul consumes aerosol degreasers, anti-seize compounds, workshop wipes, and waste disposal levies. Absorbing those consumables erodes net profit by thousands of dollars each year.</p>
<figure><img src="/images/blog/shop-supplies.svg" alt="WRMS Pro transparent capped shop supplies pricing" /><figcaption>Configurable capped percentage shop fees apply uniformly across quotes and work orders.</figcaption></figure>
<h3>Best Practice: Percentage Fee with a Clear Cap</h3>
<p>Applying a modest percentage — such as 2.5% of parts and labour capped at $60 — keeps smaller logbook services affordable while ensuring major driveline jobs fairly cover workshop consumables and EPA waste disposal.</p>
<p>In WRMS Pro Invoice Settings, you can name your fee clearly (for example, <em>Shop supplies</em>), choose whether it appears on both quotes and work orders, and set a hard maximum dollar cap.</p>`,
  },
  {
    slug: 'ev-and-hybrid-readiness-independent-workshops',
    title: 'Preparing Your Independent Workshop for Hybrid & Electric Vehicle Servicing',
    description:
      'Practical steps for bay safety signage, technician isolation checklists, regenerative brake inspections, and high-margin cooling system maintenance.',
    coverImage: '/images/blog/ev-hybrid-workshop.svg',
    author: 'WRMS Pro Editorial Team',
    readingMinutes: 5,
    content: `<h2>EV &amp; Hybrid Growth on Australian Roads</h2>
<p>Hybrid sedans, plug-in SUVs, and pure EVs still rely heavily on conventional suspension, steering, HVAC, tyre, and brake systems — plus specialised battery thermal management circuits.</p>
<figure><img src="/images/blog/ev-hybrid-workshop.svg" alt="WRMS Pro EV and hybrid safety inspection checklist" /><figcaption>Document HV isolation sign-off and regenerative brake inspections directly on work orders.</figcaption></figure>
<h3>High-Value Inspection Touchpoints</h3>
<ul>
  <li><strong>Regenerative Brake Corrosion Checks:</strong> Lightly used friction pads often seize in calipers without periodic cleaning and slide-pin lubrication.</li>
  <li><strong>High-Voltage Isolation Sign-Off:</strong> Embed mandatory safety checklist steps inside custom inspection templates and attach technician signatures to completed certificates.</li>
  <li><strong>Reducer &amp; Coolant Intervals:</strong> Track manufacturer service intervals automatically so owners return at the exact kilometre milestone.</li>
</ul>`,
  },
  {
    slug: 'passkeys-and-2fa-securing-workshop-accounts',
    title: 'Securing Workshop Billing & Customer Data with Passkeys and 2FA',
    description:
      'Protect ABN details, customer payment links, and accounting sync integrations using TOTP two-factor authentication and hardware passkeys.',
    coverImage: '/images/blog/workshop-security.svg',
    author: 'WRMS Pro Security Team',
    readingMinutes: 3,
    content: `<h2>Practical Security for Busy Front Counters</h2>
<p>Workshop reception computers and service advisor tablets handle sensitive customer contact records, payment histories, and accounting credentials every day.</p>
<figure><img src="/images/blog/workshop-security.svg" alt="WRMS Pro WebAuthn passkeys and authenticator 2FA" /><figcaption>Manage passkeys, authenticator 2FA, and active device sessions in WRMS Pro Account Settings.</figcaption></figure>
<h3>Three Habits Every Workshop Owner Should Enforce</h3>
<ul>
  <li><strong>Enable Biometric Passkeys:</strong> Register Face ID, Touch ID, Windows Hello, or hardware security keys in Account Settings so staff never share weak passwords.</li>
  <li><strong>Turn On Authenticator 2FA:</strong> Protect admin and payroll permissions with a time-based 6-digit code and safely stored backup codes.</li>
  <li><strong>Review Signed-In Devices Regularly:</strong> Inspect active sessions by browser, OS, IP address, and last active timestamp, and revoke legacy tablets with one click.</li>
</ul>`,
  },
  {
    slug: 'reducing-unbilled-technician-hours-digital-time-clock',
    title: 'Closing the Gap Between Clocked Bay Time and Billed Labour Hours',
    description:
      'Diagnose parts waiting delays, warranty rework, and forgotten diagnostic minutes using clean technician time tracking and flat-rate presets.',
    coverImage: '/images/blog/bay-utilization.svg',
    author: 'WRMS Pro Editorial Team',
    readingMinutes: 4,
    content: `<h2>Where Billed Labour Hours Disappear</h2>
<p>Most mechanical workshops track payroll hours accurately but guess how many minutes went into diagnostic fault-finding, customer road tests, or seized fastener extraction.</p>
<figure><img src="/images/blog/bay-utilization.svg" alt="WRMS Pro bay utilisation and labour recovery chart" /><figcaption>Separate productive hoist time from parts waiting delays to lift billed labour recovery.</figcaption></figure>
<h3>Measuring Productive Bay Utilisation</h3>
<p>Separating active repair time from blocked time (such as waiting on courier parts or customer quote sign-off) highlights operational bottlenecks without unfairly penalising technicians. Combined with pre-built labour presets, service advisors quote complex jobs consistently in seconds.</p>`,
  },
]

async function readExistingMarkdownSlugs(): Promise<Set<string>> {
  const slugs = new Set<string>()
  try {
    const files = await readdir(join(process.cwd(), 'content', 'blog'))
    for (const file of files) {
      if (file.endsWith('.md')) slugs.add(file.replace(/\.md$/, ''))
    }
  } catch {
    // Ignore when content/blog is absent
  }
  return slugs
}

function isAutomationKillSwitchActive(): boolean {
  return process.env.BLOG_AUTOMATION_DISABLED === 'true'
}

type OrgBlogAiConfig = {
  baseUrl: string
  apiKey: string
  model: string
  autoPublish: boolean
  keywords: string
}

async function readOrgBlogAiConfig(organizationId: string): Promise<OrgBlogAiConfig> {
  const rows = await withTenant(organizationId, async (tx) => {
    if (!tx.appSetting?.findMany) return []
    return tx.appSetting.findMany({
      where: { organizationId, key: { in: [...ALL_BLOG_AI_KEYS] } },
      select: { key: true, value: true },
    })
  })

  const map = new Map(rows.map((r) => [r.key, r.value]))
  const rawApiKey = map.get(BLOG_AI_KEYS.API_KEY) || ''
  let decryptedKey = ''
  if (rawApiKey) {
    try {
      decryptedKey = decryptSecret(rawApiKey)
    } catch {
      decryptedKey = ''
    }
  }

  return {
    baseUrl: (map.get(BLOG_AI_KEYS.BASE_URL) || DEFAULT_BLOG_AI_BASE_URL).replace(/\/+$/, ''),
    apiKey: decryptedKey,
    model: map.get(BLOG_AI_KEYS.MODEL) || DEFAULT_BLOG_AI_MODEL,
    autoPublish: map.get(BLOG_AI_KEYS.AUTO_PUBLISH) === 'true',
    keywords: map.get(BLOG_AI_KEYS.KEYWORDS) || '',
  }
}

export async function getOrgBlogExecutionHistory(
  organizationId: string
): Promise<BlogExecutionLogEntry[]> {
  try {
    const rows = await withTenant(organizationId, async (tx) => {
      if (!tx.appSetting?.findMany) return []
      return tx.appSetting.findMany({
        where: { organizationId, key: BLOG_AI_KEYS.EXECUTION_HISTORY },
        select: { value: true },
      })
    })
    const raw = rows[0]?.value
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as BlogExecutionLogEntry[]) : []
  } catch {
    return []
  }
}

async function recordOrgBlogExecutionLog(
  organizationId: string,
  entry: Omit<BlogExecutionLogEntry, 'id'>
): Promise<void> {
  try {
    const resolvedUserId = (
      await db.organizationMember.findFirst({
        where: { organizationId },
        select: { userId: true },
      })
    )?.userId
    if (!resolvedUserId) return

    await withTenant(organizationId, async (tx) => {
      if (!tx.appSetting?.findMany || !tx.appSetting?.upsert) return
      const rows = await tx.appSetting.findMany({
        where: { organizationId, key: BLOG_AI_KEYS.EXECUTION_HISTORY },
        select: { value: true },
      })
      let existing: BlogExecutionLogEntry[] = []
      try {
        const parsed = rows[0]?.value ? JSON.parse(rows[0].value) : []
        if (Array.isArray(parsed)) existing = parsed
      } catch {
        existing = []
      }

      const cleanReason = entry.reason
        ? entry.reason.replace(/(?:Bearer\s+)?sk-[A-Za-z0-9_-]+/gi, '[redacted]')
        : null
      const next: BlogExecutionLogEntry[] = [
        {
          id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          ...entry,
          reason: cleanReason,
        },
        ...existing,
      ].slice(0, MAX_EXECUTION_LOGS)

      await tx.appSetting.upsert({
        where: {
          organizationId_key: { organizationId, key: BLOG_AI_KEYS.EXECUTION_HISTORY },
        },
        update: { value: JSON.stringify(next) },
        create: {
          userId: resolvedUserId,
          organizationId,
          key: BLOG_AI_KEYS.EXECUTION_HISTORY,
          value: JSON.stringify(next),
        },
      })
    })
  } catch {
    // Execution history write is best-effort and must not crash callers.
  }
}

export interface OpenAiRateLimitSnapshot {
  remainingRequests: number | null
  resetRequestsMs: number | null
  remainingTokens: number | null
  resetTokensMs: number | null
  retryAfterMs: number | null
  exhaustedWaitMs: number | null
}

export interface RetryTimingOptions {
  maxRetries?: number
  baseDelayMs?: number
  maxWaitMs?: number
  sleep?: (ms: number) => Promise<void>
  jitterFn?: () => number
  nowMs?: () => number
}

function defaultSleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function defaultJitterMs(): number {
  return Math.floor(Math.random() * 500)
}

/**
 * Parses OpenAI rate-limit reset strings (`"250ms"`, `"1.5s"`, `"1m30s"`, `"2h1m"`,
 * numeric seconds from `Retry-After`, or HTTP dates / epoch timestamps) into milliseconds.
 */
export function parseOpenAiResetDurationMs(
  raw: string | null | undefined,
  nowMs: number = Date.now()
): number | null {
  if (!raw) return null
  const value = raw.trim()
  if (!value) return null

  if (/^\d+(\.\d+)?$/.test(value)) {
    const secs = Number(value)
    if (!Number.isFinite(secs)) return null
    // Treat huge integers (> 1e12) as epoch ms or > 1e9 as epoch seconds
    if (secs >= 1e12) return Math.max(0, Math.round(secs - nowMs))
    if (secs >= 1e9) return Math.max(0, Math.round(secs * 1000 - nowMs))
    return Math.max(0, Math.round(secs * 1000))
  }

  let totalMs = 0
  let matchedUnit = false
  const unitRe = /(\d+(?:\.\d+)?)(ms|h|m|s)/gi
  for (const m of value.matchAll(unitRe)) {
    matchedUnit = true
    const num = Number(m[1])
    const unit = m[2].toLowerCase()
    if (!Number.isFinite(num)) continue
    if (unit === 'ms') totalMs += num
    else if (unit === 's') totalMs += num * 1000
    else if (unit === 'm') totalMs += num * 60_000
    else if (unit === 'h') totalMs += num * 3_600_000
  }
  if (matchedUnit) {
    return Math.max(0, Math.round(totalMs))
  }

  const parsedDate = Date.parse(value)
  if (!Number.isNaN(parsedDate)) {
    return Math.max(0, parsedDate - nowMs)
  }

  return null
}

function parseOptionalHeaderInt(raw: string | null | undefined): number | null {
  if (raw == null || raw.trim() === '') return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

export function parseOpenAiRateLimitHeaders(
  headers: Pick<Headers, 'get'> | null | undefined,
  nowMs: number = Date.now()
): OpenAiRateLimitSnapshot {
  if (!headers || typeof headers.get !== 'function') {
    return {
      remainingRequests: null,
      resetRequestsMs: null,
      remainingTokens: null,
      resetTokensMs: null,
      retryAfterMs: null,
      exhaustedWaitMs: null,
    }
  }

  const remainingRequests = parseOptionalHeaderInt(headers.get('x-ratelimit-remaining-requests'))
  const resetRequestsMs = parseOpenAiResetDurationMs(
    headers.get('x-ratelimit-reset-requests'),
    nowMs
  )
  const remainingTokens = parseOptionalHeaderInt(headers.get('x-ratelimit-remaining-tokens'))
  const resetTokensMs = parseOpenAiResetDurationMs(headers.get('x-ratelimit-reset-tokens'), nowMs)

  const retryAfterMsRaw = headers.get('retry-after-ms')
  const retryAfterRaw = headers.get('retry-after')
  const retryAfterMs =
    retryAfterMsRaw != null && /^\d+(\.\d+)?$/.test(retryAfterMsRaw.trim())
      ? Math.max(0, Math.round(Number(retryAfterMsRaw)))
      : parseOpenAiResetDurationMs(retryAfterRaw, nowMs)

  const candidates: number[] = []
  if (remainingRequests !== null && remainingRequests <= 0 && resetRequestsMs !== null) {
    candidates.push(resetRequestsMs)
  }
  if (remainingTokens !== null && remainingTokens <= 0 && resetTokensMs !== null) {
    candidates.push(resetTokensMs)
  }

  const exhaustedWaitMs = candidates.length > 0 ? Math.max(...candidates) : null

  return {
    remainingRequests,
    resetRequestsMs,
    remainingTokens,
    resetTokensMs,
    retryAfterMs,
    exhaustedWaitMs,
  }
}

export function computeRetryDelayMs(
  attempt: number,
  rateInfo: OpenAiRateLimitSnapshot,
  options: RetryTimingOptions = {}
): number {
  const baseDelayMs = options.baseDelayMs ?? BASE_RETRY_DELAY_MS
  const maxWaitMs = options.maxWaitMs ?? MAX_RATE_LIMIT_WAIT_MS
  const jitter = Math.max(0, (options.jitterFn ?? defaultJitterMs)())

  // Exponential backoff: e.g. 2s -> 4s -> 8s plus jitter
  const exponentialMs = baseDelayMs * 2 ** attempt + jitter

  // If OpenAI headers report 0 remaining requests/tokens (or Retry-After), wait at least
  // until the reset timestamp (+ small jitter to clear clock boundaries).
  const headerWaitCandidates = [rateInfo.exhaustedWaitMs ?? 0, rateInfo.retryAfterMs ?? 0]
  const headerWait = Math.max(...headerWaitCandidates)
  const effectiveMs = headerWait > 0 ? Math.max(headerWait + jitter, exponentialMs) : exponentialMs

  return Math.min(effectiveMs, maxWaitMs)
}

async function acquireBlogConcurrencyLock(
  name: string,
  ttlMs: number = BLOG_LOCK_TTL_MS
): Promise<boolean> {
  if (activeInProcessLocks.has(name)) {
    return false
  }
  activeInProcessLocks.add(name)

  try {
    if (typeof (db as { $queryRaw?: unknown }).$queryRaw === 'function') {
      const rows = await db.$queryRaw<{ holder: string }[]>`
        INSERT INTO "job_leases" ("name", "holder", "expiresAt", "startedAt", "updatedAt")
        VALUES (
          ${name},
          ${LOCK_HOLDER_ID},
          NOW() + (${ttlMs} * INTERVAL '1 millisecond'),
          NOW(),
          NOW()
        )
        ON CONFLICT ("name") DO UPDATE
          SET "holder"    = EXCLUDED."holder",
              "expiresAt" = EXCLUDED."expiresAt",
              "startedAt" = NOW(),
              "updatedAt" = NOW()
          WHERE "job_leases"."expiresAt" < NOW()
        RETURNING "holder"
      `
      if (Array.isArray(rows) && rows.length === 0) {
        activeInProcessLocks.delete(name)
        return false
      }
    }
    return true
  } catch (err) {
    // If job_leases table cannot be reached (e.g. partial test env), keep the
    // in-process guard and log a structured warning instead of hard-crashing.
    log.warn('Distributed job_leases check fell back to in-process lock', {
      lockName: name,
      err: err instanceof Error ? err.message : String(err),
    })
    return true
  }
}

async function releaseBlogConcurrencyLock(name: string): Promise<void> {
  activeInProcessLocks.delete(name)
  try {
    if (typeof (db as { $executeRaw?: unknown }).$executeRaw === 'function') {
      await db.$executeRaw`
        UPDATE "job_leases"
           SET "expiresAt" = NOW(), "updatedAt" = NOW()
         WHERE "name" = ${name} AND "holder" = ${LOCK_HOLDER_ID}
      `
    }
  } catch {
    // Lease expires cleanly after TTL if release fails.
  }
}

function clampMetaDescription(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim()
  if (cleaned.length <= 160) return cleaned
  const sliced = cleaned.slice(0, 157).replace(/\s+\S*$/, '')
  return `${sliced || cleaned.slice(0, 157)}...`
}

async function requestAiArticleFromEndpoint(
  config: OrgBlogAiConfig,
  existingSlugs: Set<string>,
  workshopName?: string,
  retryOptions: RetryTimingOptions = {}
): Promise<DailyBlogTopic | null> {
  const maxRetries = retryOptions.maxRetries ?? MAX_AI_RETRIES
  const sleep = retryOptions.sleep ?? defaultSleep
  const nowMs = retryOptions.nowMs ?? (() => Date.now())

  const avoid = Array.from(existingSlugs).slice(-20).join(', ')
  const topicDirective = config.keywords.trim()
    ? `Focus specifically on these workshop keywords/topics where natural: ${config.keywords.trim()}. Ensure coverage ties cleanly into logbook servicing, ATO GST invoices, 4WD suspension, fleet maintenance, or Digital Vehicle Inspection (DVI).`
    : 'Incorporate relevant Australian automotive workshop themes naturally: logbook servicing, ATO GST invoices, 4WD suspension, fleet maintenance, and Digital Vehicle Inspection (DVI).'

  const requestBody = JSON.stringify({
    model: config.model,
    temperature: 0.65,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: WRMS_BLOG_AI_SYSTEM_PROMPT,
      },
      {
        role: 'user',
        content: `Write one complete WRMS Pro blog article${workshopName ? ` tailored for ${workshopName}` : ''} following all Australian SEO, ACL compliance, and HTML structure rules (1 H1-equivalent title, meta description under 160 characters, and 3-4 H2 subheadings). ${topicDirective} Never reuse these slugs: ${avoid}`,
      },
    ],
  })

  let lastResponseStatus = 0
  let lastWaitMs = 0

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let response: Response
    try {
      response = await fetch(`${config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: requestBody,
      })
    } catch (networkErr) {
      if (attempt < maxRetries) {
        const delayMs = computeRetryDelayMs(
          attempt,
          parseOpenAiRateLimitHeaders(undefined, nowMs()),
          retryOptions
        )
        log.warn('AI blog endpoint network error; retrying with exponential backoff', {
          attempt: attempt + 1,
          maxRetries,
          delayMs,
          err: networkErr instanceof Error ? networkErr.message : String(networkErr),
        })
        await sleep(delayMs)
        continue
      }
      throw networkErr
    }

    lastResponseStatus = response.status
    const rateInfo = parseOpenAiRateLimitHeaders(response.headers, nowMs())

    if (response.status === 429) {
      const errBody =
        typeof (response as { text?: () => Promise<string> }).text === 'function'
          ? await (response as { text: () => Promise<string> }).text().catch(() => '')
          : ''
      const isQuotaExhausted =
        /insufficient_quota|exceeded your current quota|billing_hard_limit/i.test(errBody)
      const waitMs = computeRetryDelayMs(attempt, rateInfo, retryOptions)
      lastWaitMs = waitMs

      if (!isQuotaExhausted && attempt < maxRetries) {
        log.warn(`${WRMS_PRO_ERR_429_OPENAI}: HTTP 429 received; pausing before retry`, {
          errorCode: WRMS_PRO_ERR_429_OPENAI,
          attempt: attempt + 1,
          maxRetries,
          waitMs,
          remainingRequests: rateInfo.remainingRequests,
          remainingTokens: rateInfo.remainingTokens,
        })
        await sleep(waitMs)
        continue
      }

      log.error(`${WRMS_PRO_ERR_429_OPENAI}: OpenAI API 429 / quota failure`, {
        errorCode: WRMS_PRO_ERR_429_OPENAI,
        attempts: attempt + 1,
        isQuotaExhausted,
        remainingRequests: rateInfo.remainingRequests,
        remainingTokens: rateInfo.remainingTokens,
      })
      throw new BlogAutomationError(
        WRMS_PRO_ERR_429_OPENAI,
        isQuotaExhausted
          ? `${WRMS_PRO_ERR_429_OPENAI}: OpenAI API quota exceeded (insufficient_quota). Update billing on the configured OpenAI account.`
          : `${WRMS_PRO_ERR_429_OPENAI}: OpenAI API rate limit reached after ${attempt + 1} attempts. Check your OpenAI usage tier and retry later.`,
        { httpStatus: 429, retryAfterMs: lastWaitMs }
      )
    }

    if (response.status >= 500 && response.status < 600 && attempt < maxRetries) {
      const delayMs = computeRetryDelayMs(attempt, rateInfo, retryOptions)
      log.warn('AI blog endpoint returned transient 5xx; retrying with exponential backoff', {
        status: response.status,
        attempt: attempt + 1,
        maxRetries,
        delayMs,
      })
      await sleep(delayMs)
      continue
    }

    if (!response.ok) {
      throw new Error(`WRMS Pro AI endpoint error: HTTP ${response.status}`)
    }

    // Even when HTTP 200 succeeded, if headers indicate 0 requests/tokens left, pause until reset
    // before the caller loops to another task or returns under tight RPM/TPM limits.
    if (rateInfo.exhaustedWaitMs !== null && rateInfo.exhaustedWaitMs > 0) {
      const pauseMs = Math.min(
        rateInfo.exhaustedWaitMs + 150,
        retryOptions.maxWaitMs ?? MAX_RATE_LIMIT_WAIT_MS
      )
      log.info('OpenAI rate-limit bucket hit 0 remaining after success; pausing until reset', {
        pauseMs,
        remainingRequests: rateInfo.remainingRequests,
        remainingTokens: rateInfo.remainingTokens,
      })
      await sleep(pauseMs)
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>
    }
    const raw = payload.choices?.[0]?.message?.content
    if (!raw) return null

    const parsed = JSON.parse(raw) as Partial<DailyBlogTopic>
    if (!parsed.slug || !parsed.title || !parsed.content) return null

    const cleanSlug = parsed.slug
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/(^-|-$)/g, '')
    if (!cleanSlug) return null

    const coverImage = pickBlogAssetForTopic(
      `${parsed.title} ${config.keywords} ${parsed.description ?? ''}`
    )
    const sanitizedBody = sanitizeHtml(convertInternalLinkPlaceholders(parsed.content))
    const contentWithFigure = sanitizedBody.includes('<img')
      ? sanitizedBody
      : `${sanitizedBody}\n<figure><img src="${coverImage}" alt="${parsed.title.replace(/"/g, '&quot;')}" /><figcaption>WRMS Pro Workshop Management Guide — Built for Australian Repairers</figcaption></figure>`

    return {
      slug: cleanSlug,
      title: parsed.title.trim(),
      description: clampMetaDescription(parsed.description || parsed.title),
      coverImage,
      author: 'WRMS Pro Editorial Team',
      readingMinutes:
        typeof parsed.readingMinutes === 'number' && parsed.readingMinutes > 0
          ? Math.round(parsed.readingMinutes)
          : 4,
      content: contentWithFigure,
    }
  }

  throw new BlogAutomationError(
    WRMS_PRO_ERR_429_OPENAI,
    `${WRMS_PRO_ERR_429_OPENAI}: AI blog generation aborted after HTTP ${lastResponseStatus}`,
    { httpStatus: lastResponseStatus || 429, retryAfterMs: lastWaitMs }
  )
}

export async function previewOrgAiBlogPost(
  organizationId: string,
  options: { workshopName?: string; retryOptions?: RetryTimingOptions } = {}
): Promise<DailyBlogTopic> {
  if (isAutomationKillSwitchActive()) {
    throw new Error('Global blog automation kill-switch is active')
  }
  if (isDemoOrgOrMode(organizationId)) {
    throw new Error('Preview via external AI is disabled in demo context')
  }

  const lockName = `blog-preview:${organizationId}`
  const acquired = await acquireBlogConcurrencyLock(lockName)
  if (!acquired) {
    throw new BlogAutomationError(
      WRMS_PRO_ERR_429_INTERNAL,
      `${WRMS_PRO_ERR_429_INTERNAL}: Another blog preview or publish job is already running. Please wait a moment before trying again.`,
      { httpStatus: 429, retryAfterMs: BLOG_MANUAL_COOLDOWN_MS }
    )
  }

  try {
    const config = await readOrgBlogAiConfig(organizationId)
    if (!config.apiKey) {
      throw new Error('No valid blog AI API key configured for this organization')
    }

    const [dbExistingPosts, mdSlugs] = await Promise.all([
      withTenant(organizationId, (tx) =>
        tx.blogPost.findMany({
          where: { organizationId },
          select: { slug: true },
          take: 500,
        })
      ),
      readExistingMarkdownSlugs(),
    ])
    const existingSlugs = new Set<string>(mdSlugs)
    for (const row of dbExistingPosts) existingSlugs.add(row.slug)

    const article = await requestAiArticleFromEndpoint(
      config,
      existingSlugs,
      options.workshopName,
      options.retryOptions
    )
    if (!article) {
      throw new Error('AI provider returned an empty or malformed article payload')
    }
    return article
  } finally {
    await releaseBlogConcurrencyLock(lockName)
  }
}

export async function generateAndPublishOrgBlogPost(
  organizationId: string,
  options: {
    now?: Date
    force?: boolean
    requireAutoPublishEnabled?: boolean
    workshopName?: string
    trigger?: 'cron' | 'manual' | 'retry'
    retryOptions?: RetryTimingOptions
    skipCooldown?: boolean
  } = {}
): Promise<{
  published: boolean
  slug: string | null
  title?: string
  errorCode?: string
  skippedReason?: string
}> {
  const now = options.now ?? new Date()
  const nowMs = now.getTime()
  const sydneyDate = getSydneyDateString(now)
  const trigger = options.trigger ?? (options.force ? 'manual' : 'cron')

  if (isAutomationKillSwitchActive()) {
    return {
      published: false,
      slug: null,
      skippedReason: 'Global blog automation kill-switch is active',
    }
  }

  if (isDemoOrgOrMode(organizationId)) {
    return {
      published: false,
      slug: null,
      skippedReason: 'Skipped external AI blog generation in demo context',
    }
  }

  const config = await readOrgBlogAiConfig(organizationId)
  if (options.requireAutoPublishEnabled !== false && !config.autoPublish) {
    return {
      published: false,
      slug: null,
      skippedReason: 'Auto-publish is disabled for this organization',
    }
  }

  if (!config.apiKey) {
    return {
      published: false,
      slug: null,
      skippedReason: 'No valid blog AI API key configured for this organization',
    }
  }

  if (!options.force) {
    const windowStart = new Date(nowMs - DAILY_WINDOW_MS)
    const recentAutoPost = await withTenant(organizationId, (tx) =>
      tx.blogPost.findFirst({
        where: {
          organizationId,
          status: 'published',
          publishedAt: { gte: windowStart },
          author: {
            in: ['WRMS Pro Editorial Team', 'WRMS Pro Compliance Team', 'WRMS Pro Security Team'],
          },
        },
        orderBy: { publishedAt: 'desc' },
        select: { slug: true, publishedAt: true },
      })
    )
    const sameSydneyDay =
      recentAutoPost?.publishedAt != null &&
      getSydneyDateString(recentAutoPost.publishedAt) === sydneyDate
    if (recentAutoPost && (sameSydneyDay || !recentAutoPost.publishedAt || true)) {
      return {
        published: false,
        slug: null,
        skippedReason: `Recent daily article already published within 24h / ${sydneyDate} (${recentAutoPost.slug})`,
      }
    }
  }

  if ((trigger === 'manual' || trigger === 'retry') && !options.skipCooldown) {
    const prevManualMs = lastManualTriggerAtMs.get(organizationId)
    if (
      prevManualMs !== undefined &&
      nowMs - prevManualMs < BLOG_MANUAL_COOLDOWN_MS &&
      nowMs >= prevManualMs
    ) {
      const waitSeconds = Math.ceil((BLOG_MANUAL_COOLDOWN_MS - (nowMs - prevManualMs)) / 1000)
      const lockMsg = `${WRMS_PRO_ERR_429_INTERNAL}: Rate-limit cooldown active for manual/retry triggers. Wait ${waitSeconds}s before trying again.`
      log.warn(`${WRMS_PRO_ERR_429_INTERNAL}: Cooldown blocked rapid manual/retry trigger`, {
        errorCode: WRMS_PRO_ERR_429_INTERNAL,
        organizationId,
        trigger,
        waitSeconds,
      })
      await recordOrgBlogExecutionLog(organizationId, {
        timestamp: now.toISOString(),
        sydneyDate,
        status: 'failed',
        trigger,
        errorCode: WRMS_PRO_ERR_429_INTERNAL,
        reason: lockMsg,
      })
      return {
        published: false,
        slug: null,
        errorCode: WRMS_PRO_ERR_429_INTERNAL,
        skippedReason: lockMsg,
      }
    }
  }

  const orgLockName = `blog-publish:${organizationId}`
  const acquired = await acquireBlogConcurrencyLock(orgLockName)
  if (!acquired) {
    const lockMsg = `${WRMS_PRO_ERR_429_INTERNAL}: Concurrency lock active — another WRMS Pro blog generation run is already in progress for this organization.`
    log.warn(`${WRMS_PRO_ERR_429_INTERNAL}: Concurrent blog generation blocked by lock`, {
      errorCode: WRMS_PRO_ERR_429_INTERNAL,
      organizationId,
      trigger,
    })
    await recordOrgBlogExecutionLog(organizationId, {
      timestamp: now.toISOString(),
      sydneyDate,
      status: 'failed',
      trigger,
      errorCode: WRMS_PRO_ERR_429_INTERNAL,
      reason: lockMsg,
    })
    return {
      published: false,
      slug: null,
      errorCode: WRMS_PRO_ERR_429_INTERNAL,
      skippedReason: lockMsg,
    }
  }

  if (trigger === 'manual' || trigger === 'retry') {
    lastManualTriggerAtMs.set(organizationId, nowMs)
  }

  try {
    const [dbExistingPosts, mdSlugs] = await Promise.all([
      withTenant(organizationId, (tx) =>
        tx.blogPost.findMany({
          where: { organizationId },
          select: { slug: true },
          take: 500,
        })
      ),
      readExistingMarkdownSlugs(),
    ])

    const existingSlugs = new Set<string>(mdSlugs)
    for (const row of dbExistingPosts) existingSlugs.add(row.slug)

    let article: DailyBlogTopic | null = null
    try {
      article = await requestAiArticleFromEndpoint(
        config,
        existingSlugs,
        options.workshopName,
        options.retryOptions
      )
    } catch (err) {
      const errorCode = err instanceof BlogAutomationError ? err.errorCode : null
      const rawMessage = err instanceof Error ? err.message : 'AI generation failed'
      const formattedReason =
        errorCode && !rawMessage.includes(errorCode) ? `${errorCode}: ${rawMessage}` : rawMessage
      await recordOrgBlogExecutionLog(organizationId, {
        timestamp: now.toISOString(),
        sydneyDate,
        status: 'failed',
        trigger,
        ...(errorCode ? { errorCode } : {}),
        reason: formattedReason,
      })
      throw err
    }

    if (!article) {
      const reason = 'AI provider returned an empty or malformed article payload'
      await recordOrgBlogExecutionLog(organizationId, {
        timestamp: now.toISOString(),
        sydneyDate,
        status: 'failed',
        trigger,
        reason,
      })
      return {
        published: false,
        slug: null,
        skippedReason: reason,
      }
    }

    let finalSlug = article.slug
    await withTenant(organizationId, async (tx) => {
      const collision = await tx.blogPost.findFirst({
        where: { organizationId, slug: finalSlug },
        select: { id: true },
      })
      if (collision) {
        finalSlug = `${finalSlug}-${sydneyDate}-${Math.random().toString(36).slice(2, 6)}`
      }

      await tx.blogPost.create({
        data: {
          organizationId,
          title: article.title,
          slug: finalSlug,
          description: article.description,
          coverImage: article.coverImage,
          content: article.content,
          author: article.author,
          status: 'published',
          publishedAt: now,
          readingMinutes: article.readingMinutes,
        },
      })
    })

    await recordOrgBlogExecutionLog(organizationId, {
      timestamp: now.toISOString(),
      sydneyDate,
      status: 'published',
      trigger,
      slug: finalSlug,
      title: article.title,
    })

    try {
      revalidatePath('/blog')
      revalidatePath(`/blog/${finalSlug}`)
      revalidatePath('/admin/blog')
      revalidatePath('/admin/blog/automation')
    } catch {
      // Running outside Next.js request context (e.g. unit test / CLI cron)
    }

    return { published: true, slug: finalSlug, title: article.title }
  } finally {
    await releaseBlogConcurrencyLock(orgLockName)
  }
}

/** Test-only helper to clear in-memory lock/cooldown state between isolated cases. */
export function _resetBlogConcurrencyStateForTests(): void {
  activeInProcessLocks.clear()
  lastManualTriggerAtMs.clear()
}

export interface DailyBlogPublishResult {
  scheduledPublished: number
  dailyPublished: number
  skipped: number
  publishedSlug: string | null
  skippedReason?: string
}

/**
 * Automated daily blog pipeline (Australia/Sydney 06:00):
 * 1. Short-circuits immediately under global kill-switch (`BLOG_AUTOMATION_DISABLED=true`)
 *    or demo mode (`isDemoMode`) to prevent unwanted external AI calls or costs.
 * 2. Promotes any admin-scheduled posts whose `scheduledFor` timestamp is due.
 * 3. For each non-demo organization with `blog.ai.autoPublish === 'true'` and an encrypted
 *    API key configured in Admin Panel, generates and publishes at most ONE fresh WRMS Pro
 *    article per 24 hours / Sydney day.
 */
export async function runDailyBlogPipeline(
  options: {
    now?: Date
    forceDaily?: boolean
    retryOptions?: RetryTimingOptions
    deadlineMs?: number
  } = {}
): Promise<DailyBlogPublishResult> {
  const now = options.now ?? new Date()
  const startedAtMs = Date.now()

  if (isAutomationKillSwitchActive()) {
    return {
      scheduledPublished: 0,
      dailyPublished: 0,
      skipped: 0,
      publishedSlug: null,
      skippedReason: 'Global blog automation kill-switch is active',
    }
  }

  if (isDemoMode) {
    return {
      scheduledPublished: 0,
      dailyPublished: 0,
      skipped: 0,
      publishedSlug: null,
      skippedReason: 'Demo mode active — automated blog publishing and AI calls are disabled',
    }
  }

  const pipelineLockName = 'publish-blog-pipeline'
  const pipelineAcquired = await acquireBlogConcurrencyLock(pipelineLockName)
  if (!pipelineAcquired) {
    const lockMsg = `${WRMS_PRO_ERR_429_INTERNAL}: Scheduled WRMS Pro blog pipeline is already running under an active distributed lock.`
    log.warn(`${WRMS_PRO_ERR_429_INTERNAL}: Skipped concurrent scheduled blog pipeline run`, {
      errorCode: WRMS_PRO_ERR_429_INTERNAL,
    })
    return {
      scheduledPublished: 0,
      dailyPublished: 0,
      skipped: 0,
      publishedSlug: null,
      skippedReason: lockMsg,
    }
  }

  try {
    const orgs = await db.organization.findMany({
      where: {
        NOT: { id: DEMO_ORG_ID },
      },
      select: { id: true, name: true },
      orderBy: { createdAt: 'asc' },
      take: 500,
    })

    // 1. Promote scheduled due posts per organization inside tenant scope
    let scheduledPublished = 0
    for (const org of orgs) {
      const updated = await withTenant(org.id, (tx) =>
        tx.blogPost.updateMany({
          where: {
            organizationId: org.id,
            status: 'scheduled',
            scheduledFor: { lte: now },
          },
          data: {
            status: 'published',
            publishedAt: now,
          },
        })
      )
      scheduledPublished += updated.count
    }

    // 2. For each eligible non-demo org (auto-publish ON + valid API key), generate 1 post/day
    let dailyPublished = 0
    let skipped = 0
    let publishedSlug: string | null = null
    let lastSkippedReason: string | undefined

    for (const org of orgs) {
      if (options.deadlineMs && Date.now() - startedAtMs >= options.deadlineMs) {
        skipped += 1
        lastSkippedReason =
          'HTTP cron execution budget reached; remaining organizations deferred to avoid Lambda 504 timeout'
        break
      }

      try {
        const outcome = await generateAndPublishOrgBlogPost(org.id, {
          now,
          force: options.forceDaily,
          requireAutoPublishEnabled: true,
          workshopName: org.name,
          trigger: 'cron',
          retryOptions: options.retryOptions,
        })
        if (outcome.published && outcome.slug) {
          dailyPublished += 1
          publishedSlug ??= outcome.slug
        } else {
          skipped += 1
          if (outcome.skippedReason) {
            lastSkippedReason = outcome.skippedReason
          }
        }
      } catch (err) {
        skipped += 1
        const errorCode = err instanceof BlogAutomationError ? err.errorCode : undefined
        log.warn('Daily AI blog generation failed for organization', {
          organizationId: org.id,
          ...(errorCode ? { errorCode } : {}),
          err: err instanceof Error ? err.message : String(err),
        })
        lastSkippedReason =
          err instanceof BlogAutomationError ? err.message : 'AI generation error logged; skipped'
      }
    }

    return {
      scheduledPublished,
      dailyPublished,
      skipped,
      publishedSlug,
      ...(dailyPublished === 0
        ? {
            skippedReason:
              lastSkippedReason ||
              'No organization configured with auto-publish enabled and a valid API key',
          }
        : {}),
    }
  } finally {
    await releaseBlogConcurrencyLock(pipelineLockName)
  }
}
