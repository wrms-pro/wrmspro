import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { isDemoMode, DEMO_ORG_ID } from '@/lib/demo'

export interface DailyBlogTopic {
  slug: string
  title: string
  description: string
  coverImage: string
  author: string
  readingMinutes: number
  content: string
}

const DAILY_WINDOW_MS = 23 * 60 * 60 * 1000

export const DAILY_WRMS_BLOG_TOPICS: DailyBlogTopic[] = [
  {
    slug: 'australian-gst-tax-invoices-workshop-checklist',
    title: 'Australian GST Tax Invoices: What Every Mechanical Workshop Must Include',
    description:
      'Avoid ATO compliance headaches with clear ABN formatting, itemized GST breakdowns, and immutable invoice snapshots built into WRMS Pro.',
    coverImage: '/images/blog/day-one-automation.png',
    author: 'WRMS Pro Compliance Team',
    readingMinutes: 4,
    content: `<h2>Getting Tax Invoices Right Across Australia</h2>
<p>Every GST-registered automotive workshop in Australia is required by the Australian Taxation Office (ATO) to issue valid tax invoices for taxable sales exceeding \$82.50 (including GST). Missing an ABN, blurring GST components, or overwriting finalised job numbers can trigger costly BAS reconciliation delays.</p>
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
    coverImage: '/images/blog/day-one-automation.png',
    author: 'WRMS Pro Editorial Team',
    readingMinutes: 5,
    content: `<h2>Why Fleet Accounts Stabilise Workshop Cash Flow</h2>
<p>Local trade utes, courier vans, and municipal vehicles run predictable annual kilometres. Structuring preventative maintenance programs around distance and time intervals turns sporadic breakdown repairs into recurring bay bookings.</p>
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
    coverImage: '/images/blog/day-one-automation.png',
    author: 'WRMS Pro Editorial Team',
    readingMinutes: 4,
    content: `<h2>Monetising Customer Wheel &amp; Tyre Storage</h2>
<p>Whether serving track-day enthusiasts with semi-slicks or touring 4WD owners swapping between highway terrain and mud-terrain wheel sets, storage tracking quickly breaks down on clipboards.</p>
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
    coverImage: '/images/blog/day-one-automation.png',
    author: 'WRMS Pro Editorial Team',
    readingMinutes: 4,
    content: `<h2>Stopping Silent Margin Erosion in Service Bays</h2>
<p>Every oil change and brake overhaul consumes aerosol degreasers, anti-seize compounds, workshop wipes, and waste disposal levies. Absorbing those consumables erodes net profit by thousands of dollars each year.</p>
<h3>Best Practice: Percentage Fee with a Clear Cap</h3>
<p>Applying a modest percentage — such as 2.5% of parts and labour capped at \$60 — keeps smaller logbook services affordable while ensuring major driveline jobs fairly cover workshop consumables and EPA waste disposal.</p>
<p>In WRMS Pro Invoice Settings, you can name your fee clearly (for example, <em>Shop supplies</em>), choose whether it appears on both quotes and work orders, and set a hard maximum dollar cap.</p>`,
  },
  {
    slug: 'ev-and-hybrid-readiness-independent-workshops',
    title: 'Preparing Your Independent Workshop for Hybrid & Electric Vehicle Servicing',
    description:
      'Practical steps for bay safety signage, technician isolation checklists, regenerative brake inspections, and high-margin cooling system maintenance.',
    coverImage: '/images/blog/day-one-automation.png',
    author: 'WRMS Pro Editorial Team',
    readingMinutes: 5,
    content: `<h2>EV &amp; Hybrid Growth on Australian Roads</h2>
<p>Hybrid sedans, plug-in SUVs, and pure EVs still rely heavily on conventional suspension, steering, HVAC, tyre, and brake systems — plus specialised battery thermal management circuits.</p>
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
    coverImage: '/images/blog/day-one-automation.png',
    author: 'WRMS Pro Security Team',
    readingMinutes: 3,
    content: `<h2>Practical Security for Busy Front Counters</h2>
<p>Workshop reception computers and service advisor tablets handle sensitive customer contact records, payment histories, and accounting credentials every day.</p>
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
    coverImage: '/images/blog/day-one-automation.png',
    author: 'WRMS Pro Editorial Team',
    readingMinutes: 4,
    content: `<h2>Where Billed Labour Hours Disappear</h2>
<p>Most mechanical workshops track payroll hours accurately but guess how many minutes went into diagnostic fault-finding, customer road tests, or seized fastener extraction.</p>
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

async function resolveBlogTargetOrgId(): Promise<string | null> {
  if (process.env.BLOG_DEFAULT_ORGANIZATION_ID?.trim()) {
    const org = await db.organization.findUnique({
      where: { id: process.env.BLOG_DEFAULT_ORGANIZATION_ID.trim() },
      select: { id: true },
    })
    if (org) return org.id
  }

  const org = await db.organization.findFirst({
    where: {
      NOT: { id: DEMO_ORG_ID },
    },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  })
  if (org) return org.id

  const fallback = await db.organization.findFirst({
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  })
  return fallback?.id ?? null
}

async function tryGenerateAiArticle(existingSlugs: Set<string>): Promise<DailyBlogTopic | null> {
  // Never incur external AI costs from demo environments or unless explicitly enabled
  if (isDemoMode || process.env.WRMS_BLOG_AI_ENABLED !== 'true') {
    return null
  }
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) return null

  try {
    const { default: OpenAI } = await import('openai')
    const client = new OpenAI({ apiKey })
    const avoid = Array.from(existingSlugs).slice(-15).join(', ')

    const completion = await client.chat.completions.create({
      model: process.env.WRMS_BLOG_AI_MODEL || 'gpt-4o-mini',
      temperature: 0.6,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are an Australian automotive workshop operations editor for WRMS Pro. Write 100% original, practical, SEO-friendly advice for mechanical workshops, GST/ATO invoicing, ACL compliance, fleet maintenance, and digital inspections. Return strict JSON with keys: slug, title, description, readingMinutes (integer), content (valid HTML using h2, h3, p, ul, li tags only).',
        },
        {
          role: 'user',
          content: `Create one new WRMS Pro blog article for Australian workshop owners. Do not reuse any of these slugs: ${avoid}`,
        },
      ],
    })

    const raw = completion.choices[0]?.message?.content
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<DailyBlogTopic>
    if (!parsed.slug || !parsed.title || !parsed.content || existingSlugs.has(parsed.slug)) {
      return null
    }
    const cleanSlug = parsed.slug
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/(^-|-$)/g, '')
    if (!cleanSlug || existingSlugs.has(cleanSlug)) return null

    return {
      slug: cleanSlug,
      title: parsed.title,
      description: parsed.description || parsed.title,
      coverImage: '/images/blog/day-one-automation.png',
      author: 'WRMS Pro Editorial Team',
      readingMinutes: typeof parsed.readingMinutes === 'number' ? parsed.readingMinutes : 4,
      content: parsed.content,
    }
  } catch {
    return null
  }
}

export interface DailyBlogPublishResult {
  scheduledPublished: number
  dailyPublished: number
  publishedSlug: string | null
  skippedReason?: string
}

/**
 * Automated daily blog pipeline:
 * 1. Promotes any admin-scheduled posts whose scheduledFor timestamp is due.
 * 2. Publishes at most one new WRMS Pro article per 24 hours from the curated topic library
 *    (or optional AI endpoint when explicitly enabled and non-demo).
 */
export async function runDailyBlogPipeline(
  options: { now?: Date; forceDaily?: boolean } = {}
): Promise<DailyBlogPublishResult> {
  const now = options.now ?? new Date()

  // 1. Promote scheduled due posts per organization inside tenant scope
  let scheduledPublished = 0
  const orgs = await db.organization.findMany({
    select: { id: true },
    orderBy: { createdAt: 'asc' },
    take: 500,
  })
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

  // 2. Resolve target organization for automated daily WRMS Pro publishing
  const organizationId = await resolveBlogTargetOrgId()
  if (!organizationId) {
    return {
      scheduledPublished,
      dailyPublished: 0,
      publishedSlug: null,
      skippedReason: 'No organization available for blog publishing',
    }
  }

  // 3. Enforce 24h cadence for automated daily posts unless explicitly forced
  if (!options.forceDaily) {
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
        select: { slug: true },
      })
    )
    if (recentAutoPost) {
      return {
        scheduledPublished,
        dailyPublished: 0,
        publishedSlug: null,
        skippedReason: `Recent daily article already published within 24h (${recentAutoPost.slug})`,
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

  let nextTopic =
    (await tryGenerateAiArticle(existingSlugs)) ??
    DAILY_WRMS_BLOG_TOPICS.find((t) => !existingSlugs.has(t.slug)) ??
    null

  if (!nextTopic) {
    return {
      scheduledPublished,
      dailyPublished: 0,
      publishedSlug: null,
      skippedReason: 'All queued daily blog topics are already published',
    }
  }

  // Ensure slug uniqueness and create inside tenant scope
  await withTenant(organizationId, async (tx) => {
    const slugCollision = await tx.blogPost.findFirst({
      where: { organizationId, slug: nextTopic!.slug },
      select: { id: true },
    })
    if (slugCollision) {
      nextTopic = {
        ...nextTopic!,
        slug: `${nextTopic!.slug}-${now.toISOString().slice(0, 10)}`,
      }
    }

    await tx.blogPost.create({
      data: {
        organizationId,
        title: nextTopic!.title,
        slug: nextTopic!.slug,
        description: nextTopic!.description,
        coverImage: nextTopic!.coverImage,
        content: nextTopic!.content,
        author: nextTopic!.author,
        status: 'published',
        publishedAt: now,
        readingMinutes: nextTopic!.readingMinutes,
      },
    })
  })

  return {
    scheduledPublished,
    dailyPublished: 1,
    publishedSlug: nextTopic.slug,
  }
}
