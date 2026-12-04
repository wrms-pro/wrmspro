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

export { BLOG_CRON_TIMEZONE }

const log = logger.child({ component: 'daily-blog-automation' })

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
        ? entry.reason.replace(/sk-[A-Za-z0-9_-]+/g, '[redacted]')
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

async function requestAiArticleFromEndpoint(
  config: OrgBlogAiConfig,
  existingSlugs: Set<string>,
  workshopName?: string
): Promise<DailyBlogTopic | null> {
  const avoid = Array.from(existingSlugs).slice(-20).join(', ')
  const topicDirective = config.keywords.trim()
    ? `Focus specifically on these workshop keywords/topics where natural: ${config.keywords.trim()}.`
    : 'Focus on Australian automotive repair workshops, GST/ATO tax invoice compliance, Australian Consumer Law (ACL) statutory warranties, digital vehicle inspections (DVI), fleet maintenance, or parts & tyre inventory profitability.'

  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.65,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are a senior automotive workshop operations editor writing for WRMS Pro (https://www.wrmspro.com.au), an Australian workshop management software platform. Produce 100% original, practical, SEO-friendly articles using Australian English spelling (tyres, labour, servicing, GST, ABN, rego). Never mention competitor brands. Return strict JSON with keys: slug (kebab-case ASCII), title (max 65 chars), description (100-155 chars), readingMinutes (integer 3-6), and content (clean HTML using h2, h3, p, ul, ol, li, strong, em tags only).',
        },
        {
          role: 'user',
          content: `Write one complete WRMS Pro blog article${workshopName ? ` for ${workshopName}` : ''}. ${topicDirective} Never reuse these slugs: ${avoid}`,
        },
      ],
    }),
  })

  if (!response.ok) {
    throw new Error(`AI blog endpoint returned HTTP ${response.status}`)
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
  const sanitizedBody = sanitizeHtml(parsed.content)
  const contentWithFigure = sanitizedBody.includes('<img')
    ? sanitizedBody
    : `${sanitizedBody}\n<figure><img src="${coverImage}" alt="${parsed.title.replace(/"/g, '&quot;')}" /><figcaption>WRMS Pro Workshop Management Guide — Built for Australian Repairers</figcaption></figure>`

  return {
    slug: cleanSlug,
    title: parsed.title.trim(),
    description: (parsed.description || parsed.title).trim(),
    coverImage,
    author: 'WRMS Pro Editorial Team',
    readingMinutes:
      typeof parsed.readingMinutes === 'number' && parsed.readingMinutes > 0
        ? Math.round(parsed.readingMinutes)
        : 4,
    content: contentWithFigure,
  }
}

export async function previewOrgAiBlogPost(
  organizationId: string,
  options: { workshopName?: string } = {}
): Promise<DailyBlogTopic> {
  if (isAutomationKillSwitchActive()) {
    throw new Error('Global blog automation kill-switch is active')
  }
  if (isDemoOrgOrMode(organizationId)) {
    throw new Error('Preview via external AI is disabled in demo context')
  }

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

  const article = await requestAiArticleFromEndpoint(config, existingSlugs, options.workshopName)
  if (!article) {
    throw new Error('AI provider returned an empty or malformed article payload')
  }
  return article
}

export async function generateAndPublishOrgBlogPost(
  organizationId: string,
  options: {
    now?: Date
    force?: boolean
    requireAutoPublishEnabled?: boolean
    workshopName?: string
    trigger?: 'cron' | 'manual' | 'retry'
  } = {}
): Promise<{ published: boolean; slug: string | null; title?: string; skippedReason?: string }> {
  const now = options.now ?? new Date()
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
    const windowStart = new Date(now.getTime() - DAILY_WINDOW_MS)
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
    article = await requestAiArticleFromEndpoint(config, existingSlugs, options.workshopName)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI generation failed'
    await recordOrgBlogExecutionLog(organizationId, {
      timestamp: now.toISOString(),
      sydneyDate,
      status: 'failed',
      trigger,
      reason: message,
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
}

export interface DailyBlogPublishResult {
  scheduledPublished: number
  dailyPublished: number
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
  options: { now?: Date; forceDaily?: boolean } = {}
): Promise<DailyBlogPublishResult> {
  const now = options.now ?? new Date()

  if (isAutomationKillSwitchActive()) {
    return {
      scheduledPublished: 0,
      dailyPublished: 0,
      publishedSlug: null,
      skippedReason: 'Global blog automation kill-switch is active',
    }
  }

  if (isDemoMode) {
    return {
      scheduledPublished: 0,
      dailyPublished: 0,
      publishedSlug: null,
      skippedReason: 'Demo mode active — automated blog publishing and AI calls are disabled',
    }
  }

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
  let publishedSlug: string | null = null
  let lastSkippedReason: string | undefined

  for (const org of orgs) {
    try {
      const outcome = await generateAndPublishOrgBlogPost(org.id, {
        now,
        force: options.forceDaily,
        requireAutoPublishEnabled: true,
        workshopName: org.name,
        trigger: 'cron',
      })
      if (outcome.published && outcome.slug) {
        dailyPublished += 1
        publishedSlug ??= outcome.slug
      } else if (outcome.skippedReason) {
        lastSkippedReason = outcome.skippedReason
      }
    } catch (err) {
      log.warn('Daily AI blog generation failed for organization', {
        organizationId: org.id,
        err: err instanceof Error ? err.message : String(err),
      })
      lastSkippedReason = 'AI generation error logged; skipped'
    }
  }

  return {
    scheduledPublished,
    dailyPublished,
    publishedSlug,
    ...(dailyPublished === 0
      ? {
          skippedReason:
            lastSkippedReason ||
            'No organization configured with auto-publish enabled and a valid API key',
        }
      : {}),
  }
}
