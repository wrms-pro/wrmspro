import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  mockUpdateMany: vi.fn(),
  mockFindFirstPost: vi.fn(),
  mockFindManyPosts: vi.fn(),
  mockCreatePost: vi.fn(),
  mockDeleteManyPosts: vi.fn(),
  mockDeleteManyTags: vi.fn(),
  mockDeleteManyMedia: vi.fn(),
  mockFindFirstOrg: vi.fn(),
  mockFindManyOrgs: vi.fn(),
  mockAppSettingFindMany: vi.fn(),
  mockAppSettingUpsert: vi.fn(),
  mockSession: vi.fn(),
  mockMembership: vi.fn(),
  mockUserFindUnique: vi.fn(),
  tenantCalls: [] as string[],
}))

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn(async (orgId: string, fn: (tx: unknown) => Promise<unknown>) => {
    mocks.tenantCalls.push(orgId)
    return fn({
      blogPost: {
        updateMany: mocks.mockUpdateMany,
        findFirst: mocks.mockFindFirstPost,
        findMany: mocks.mockFindManyPosts,
        create: mocks.mockCreatePost,
      },
      appSetting: {
        findMany: mocks.mockAppSettingFindMany,
        upsert: mocks.mockAppSettingUpsert,
      },
      organization: {
        findUnique: vi.fn().mockResolvedValue({ name: 'Apex Workshop' }),
      },
    })
  }),
  withPlatformScope: vi.fn(),
}))

vi.mock('@/lib/db', () => {
  const mockDb = {
    blogPost: {
      updateMany: mocks.mockUpdateMany,
      findFirst: mocks.mockFindFirstPost,
      findMany: mocks.mockFindManyPosts,
      create: mocks.mockCreatePost,
      deleteMany: mocks.mockDeleteManyPosts,
    },
    blogTagOnPost: {
      deleteMany: mocks.mockDeleteManyTags,
    },
    blogMedia: {
      deleteMany: mocks.mockDeleteManyMedia,
    },
    organization: {
      findUnique: vi.fn(),
      findFirst: mocks.mockFindFirstOrg,
      findMany: mocks.mockFindManyOrgs,
    },
    organizationMember: {
      findFirst: vi.fn().mockResolvedValue({ userId: 'usr-admin' }),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(mockDb)),
  }
  return { db: mockDb }
})

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: () => mocks.mockSession(),
  getCachedMembership: () => mocks.mockMembership(),
}))

vi.mock('@/lib/cached-user', () => ({
  getCachedUserFlags: () => mocks.mockUserFindUnique(),
}))

vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn(),
  logAuditAfterResponse: vi.fn(),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
}))

import { GET, POST } from '@/app/api/cron/publish-blog/route'
import {
  getBlogAutomationSettings,
  saveBlogAutomationSettings,
} from '@/features/blog/Actions/blogAutomationActions'
import {
  _resetBlogConcurrencyStateForTests,
  BlogAutomationError,
  computeRetryDelayMs,
  DAILY_WRMS_BLOG_TOPICS,
  generateAndPublishOrgBlogPost,
  parseOpenAiRateLimitHeaders,
  parseOpenAiResetDurationMs,
  runDailyBlogPipeline,
  WRMS_BLOG_AI_SYSTEM_PROMPT,
  WRMS_PRO_ERR_429_INTERNAL,
  WRMS_PRO_ERR_429_OPENAI,
} from '@/features/blog/Lib/dailyBlogQueue'
import { purgeJunkBlogPosts } from '@/features/blog/Lib/purgeJunkBlogPosts'
import { BLOG_AI_KEYS } from '@/features/blog/Schema/blogAutomationSchema'
import { CRON_JOBS } from '@/lib/cron/jobs'
import { DEMO_ORG_ID } from '@/lib/demo'
import { decryptSecret, encryptSecret, isEncryptedSecret } from '@/lib/secret-crypto'
import { SECRET_MASK } from '@/lib/secret-settings'

const realFetch = global.fetch

describe('WRMS Pro Rebranded Blog, Encryption, Purge & Cron Automation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    _resetBlogConcurrencyStateForTests()
    mocks.tenantCalls.length = 0
    process.env.CRON_SECRET = 'super-secret-cron-token'
    delete process.env.BLOG_AUTOMATION_DISABLED
    delete process.env.DEMO_MODE
    global.fetch = realFetch
  })

  afterEach(() => {
    global.fetch = realFetch
    delete process.env.BLOG_AUTOMATION_DISABLED
  })

  it('registers 0 6 * * * publish-blog cron and ensures clean WRMS Pro branding + image assets', () => {
    expect(CRON_JOBS['publish-blog']).toBeDefined()
    expect(CRON_JOBS['publish-blog'].schedule).toBe('0 6 * * *')

    for (const topic of DAILY_WRMS_BLOG_TOPICS) {
      const combined =
        `${topic.title} ${topic.description} ${topic.content} ${topic.author}`.toLowerCase()
      expect(combined).not.toContain('torqvoice')
      expect(topic.coverImage).toMatch(/^\/images\/blog\//)
      const rel = topic.coverImage.replace(/^\//, '')
      expect(existsSync(join(process.cwd(), 'public', rel))).toBe(true)
    }
  })

  it('purgeJunkBlogPosts removes placeholders/duplicates cleanly and is idempotent on repeat runs', async () => {
    mocks.mockFindManyPosts
      .mockResolvedValueOnce([
        {
          id: 'post-junk-1',
          organizationId: 'org-1',
          slug: 'legacy-torqvoice-article',
          title: 'Torqvoice Placeholder Post',
          content: '<p>Torqvoice legacy text</p>',
          author: 'Old Author',
          updatedAt: new Date('2026-12-01'),
        },
        {
          id: 'post-good-newest',
          organizationId: 'org-1',
          slug: 'australian-gst-guide',
          title: 'Australian GST Tax Invoices',
          content:
            '<p>Every Australian mechanical workshop registered for GST must include a valid 11-digit ABN, itemised labour, and clear GST totals on tax invoices.</p>',
          author: 'WRMS Pro Compliance Team',
          updatedAt: new Date('2026-12-03'),
        },
        {
          id: 'post-good-dup-older',
          organizationId: 'org-1',
          slug: 'australian-gst-guide-dup',
          title: 'Australian GST Tax Invoices',
          content:
            '<p>Duplicate copy of the same Australian GST guide that should be pruned safely while preserving the newest copy.</p>',
          author: 'WRMS Pro Compliance Team',
          updatedAt: new Date('2026-12-02'),
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'post-good-newest',
          organizationId: 'org-1',
          slug: 'australian-gst-guide',
          title: 'Australian GST Tax Invoices',
          content:
            '<p>Every Australian mechanical workshop registered for GST must include a valid 11-digit ABN, itemised labour, and clear GST totals on tax invoices.</p>',
          author: 'WRMS Pro Compliance Team',
          updatedAt: new Date('2026-12-03'),
        },
      ])
    mocks.mockDeleteManyTags.mockResolvedValue({ count: 2 })
    mocks.mockDeleteManyMedia.mockResolvedValue({ count: 1 })
    mocks.mockDeleteManyPosts.mockResolvedValue({ count: 2 })

    const first = await purgeJunkBlogPosts()
    expect(first).toEqual({ deletedPosts: 2, deletedTags: 2, deletedMedia: 1 })
    expect(mocks.mockDeleteManyPosts).toHaveBeenCalledWith({
      where: { id: { in: ['post-junk-1', 'post-good-dup-older'] } },
    })

    const second = await purgeJunkBlogPosts()
    expect(second).toEqual({ deletedPosts: 0, deletedTags: 0, deletedMedia: 0 })
  })

  it('blocks unauthorized cron HTTP calls with 401', async () => {
    const req = new Request('https://www.wrmspro.com.au/api/cron/publish-blog', {
      method: 'POST',
      headers: { authorization: 'Bearer wrong-token' },
    })

    const res = await POST(req)
    expect(res.status).toBe(401)
    expect(mocks.mockCreatePost).not.toHaveBeenCalled()
  })

  it('cron skips daily AI generation when no organization has an API key configured', async () => {
    mocks.mockFindManyOrgs.mockResolvedValue([{ id: 'org-no-key', name: 'No Key Motors' }])
    mocks.mockUpdateMany.mockResolvedValue({ count: 1 })
    mocks.mockAppSettingFindMany.mockResolvedValue([
      { key: BLOG_AI_KEYS.AUTO_PUBLISH, value: 'true' },
    ])
    const fetchSpy = vi.fn()
    global.fetch = fetchSpy as unknown as typeof fetch

    const req = new Request('https://www.wrmspro.com.au/api/cron/publish-blog', {
      method: 'GET',
      headers: { 'x-cron-secret': 'super-secret-cron-token' },
    })

    const res = await GET(req)
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      scheduledPublished: number
      dailyPublished: number
      skippedReason?: string
    }
    expect(body.success).toBe(true)
    expect(body.scheduledPublished).toBe(1)
    expect(body.dailyPublished).toBe(0)
    expect(body.skippedReason).toMatch(/No valid blog AI API key/i)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(mocks.mockCreatePost).not.toHaveBeenCalled()
  })

  it('cron skips demo organization and demo mode without firing external AI calls', async () => {
    const fetchSpy = vi.fn()
    global.fetch = fetchSpy as unknown as typeof fetch

    const { generateAndPublishOrgBlogPost } = await import('@/features/blog/Lib/dailyBlogQueue')
    const demoOutcome = await generateAndPublishOrgBlogPost(DEMO_ORG_ID)

    expect(demoOutcome.published).toBe(false)
    expect(demoOutcome.skippedReason).toMatch(/demo context/i)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(mocks.mockCreatePost).not.toHaveBeenCalled()
  })

  it('cron generates and publishes one WRMS Pro article using the org encrypted API key and enforces 1/org/day cap', async () => {
    const encryptedKey = encryptSecret('sk-live-workshop-test-key')
    mocks.mockFindManyOrgs.mockResolvedValue([{ id: 'org-paid', name: 'Sydney Auto Works' }])
    mocks.mockUpdateMany.mockResolvedValue({ count: 0 })
    mocks.mockAppSettingFindMany.mockResolvedValue([
      { key: BLOG_AI_KEYS.AUTO_PUBLISH, value: 'true' },
      { key: BLOG_AI_KEYS.API_KEY, value: encryptedKey },
      { key: BLOG_AI_KEYS.BASE_URL, value: 'https://api.openai.com/v1' },
      { key: BLOG_AI_KEYS.MODEL, value: 'gpt-4o-mini' },
      { key: BLOG_AI_KEYS.KEYWORDS, value: 'GST invoices, brake inspections' },
    ])
    mocks.mockFindFirstPost.mockResolvedValue(null)
    mocks.mockFindManyPosts.mockResolvedValue([])
    mocks.mockCreatePost.mockResolvedValue({ id: 'post-ai-1' })

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                slug: 'gst-brake-checklists-sydney-workshops',
                title: 'GST & Brake Inspection Standards for Sydney Workshops',
                description:
                  'Improve repair accuracy and ATO compliance across Australian mechanical bays.',
                readingMinutes: 4,
                content:
                  '<h2>Digital Brake Inspections</h2><p>Documenting pad thickness builds trust with Australian drivers and streamlines GST invoicing.</p>',
              }),
            },
          },
        ],
      }),
    })
    global.fetch = fetchMock as unknown as typeof fetch

    const result = await runDailyBlogPipeline({ now: new Date('2026-12-04T06:00:00Z') })
    expect(result.dailyPublished).toBe(1)
    expect(result.publishedSlug).toBe('gst-brake-checklists-sydney-workshops')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.openai.com/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer sk-live-workshop-test-key',
        }),
      })
    )
    expect(mocks.mockCreatePost).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizationId: 'org-paid',
          status: 'published',
          coverImage: '/images/blog/gst-invoicing.svg',
        }),
      })
    )

    // Second run within 24h hits the daily cap and skips AI call
    fetchMock.mockClear()
    mocks.mockCreatePost.mockClear()
    mocks.mockFindFirstPost.mockResolvedValueOnce({
      slug: 'gst-brake-checklists-sydney-workshops',
    })

    const capped = await runDailyBlogPipeline({ now: new Date('2026-12-04T12:00:00Z') })
    expect(capped.dailyPublished).toBe(0)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(mocks.mockCreatePost).not.toHaveBeenCalled()
  })

  it('stores admin API key encrypted at rest inside withTenant and returns masked value to browser', async () => {
    mocks.mockSession.mockResolvedValue({ user: { id: 'usr-admin' } })
    mocks.mockMembership.mockResolvedValue({
      userId: 'usr-admin',
      organizationId: 'org-alpha',
      role: 'admin',
      customRole: null,
    })
    mocks.mockUserFindUnique.mockResolvedValue({ isSuperAdmin: false })
    mocks.mockAppSettingUpsert.mockResolvedValue({})

    const saveRes = await saveBlogAutomationSettings({
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-real-secret-999',
      model: 'gpt-4o-mini',
      autoPublish: true,
      keywords: 'fleet, tyres',
    })

    expect(saveRes.success).toBe(true)
    expect(mocks.tenantCalls).toContain('org-alpha')

    const apiKeyUpsert = mocks.mockAppSettingUpsert.mock.calls.find(
      (call) => call[0]?.where?.organizationId_key?.key === BLOG_AI_KEYS.API_KEY
    )?.[0]
    expect(apiKeyUpsert).toBeDefined()
    expect(apiKeyUpsert.where.organizationId_key.organizationId).toBe('org-alpha')
    const storedEncrypted = apiKeyUpsert.update.value as string
    expect(storedEncrypted).not.toContain('sk-real-secret-999')
    expect(isEncryptedSecret(storedEncrypted)).toBe(true)
    expect(decryptSecret(storedEncrypted)).toBe('sk-real-secret-999')

    // Reading settings back never leaks plaintext or encrypted payload
    mocks.mockAppSettingFindMany.mockResolvedValue([
      { key: BLOG_AI_KEYS.PROVIDER, value: 'openai' },
      { key: BLOG_AI_KEYS.BASE_URL, value: 'https://api.openai.com/v1' },
      { key: BLOG_AI_KEYS.API_KEY, value: storedEncrypted },
      { key: BLOG_AI_KEYS.MODEL, value: 'gpt-4o-mini' },
      { key: BLOG_AI_KEYS.AUTO_PUBLISH, value: 'true' },
    ])

    const readRes = await getBlogAutomationSettings()
    expect(readRes.success).toBe(true)
    expect(readRes.data?.hasApiKey).toBe(true)
    expect(readRes.data?.apiKey).toBe(SECRET_MASK)
    expect(JSON.stringify(readRes)).not.toContain('sk-real-secret-999')
  })

  it('parses OpenAI rate-limit headers and computes exponential backoff + header reset waits', () => {
    expect(parseOpenAiResetDurationMs('250ms')).toBe(250)
    expect(parseOpenAiResetDurationMs('4s')).toBe(4000)
    expect(parseOpenAiResetDurationMs('1m30s')).toBe(90000)

    const headers = new Headers({
      'x-ratelimit-remaining-requests': '0',
      'x-ratelimit-reset-requests': '12s',
      'x-ratelimit-remaining-tokens': '5000',
      'x-ratelimit-reset-tokens': '2s',
    })
    const snapshot = parseOpenAiRateLimitHeaders(headers)
    expect(snapshot.remainingRequests).toBe(0)
    expect(snapshot.resetRequestsMs).toBe(12000)
    expect(snapshot.exhaustedWaitMs).toBe(12000)

    // Attempt 0..2 exponential base = 2s -> 4s -> 8s + deterministic jitter
    const emptySnap = parseOpenAiRateLimitHeaders(new Headers())
    expect(computeRetryDelayMs(0, emptySnap, { jitterFn: () => 150 })).toBe(2150)
    expect(computeRetryDelayMs(1, emptySnap, { jitterFn: () => 150 })).toBe(4150)
    expect(computeRetryDelayMs(2, emptySnap, { jitterFn: () => 150 })).toBe(8150)

    // Wait respects reset timestamp when exhausted
    expect(computeRetryDelayMs(0, snapshot, { jitterFn: () => 100 })).toBe(12100)
  })

  it('retries HTTP 429 with exponential backoff + jitter and succeeds when upstream recovers', async () => {
    const encryptedKey = encryptSecret('sk-retry-test-key')
    mocks.mockFindManyOrgs.mockResolvedValue([{ id: 'org-retry', name: 'Melbourne Motors' }])
    mocks.mockUpdateMany.mockResolvedValue({ count: 0 })
    mocks.mockAppSettingFindMany.mockResolvedValue([
      { key: BLOG_AI_KEYS.AUTO_PUBLISH, value: 'true' },
      { key: BLOG_AI_KEYS.API_KEY, value: encryptedKey },
      { key: BLOG_AI_KEYS.BASE_URL, value: 'https://api.openai.com/v1' },
      { key: BLOG_AI_KEYS.MODEL, value: 'gpt-4o-mini' },
    ])
    mocks.mockFindFirstPost.mockResolvedValue(null)
    mocks.mockFindManyPosts.mockResolvedValue([])
    mocks.mockCreatePost.mockResolvedValue({ id: 'post-recovered' })

    const sleepDurations: number[] = []
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('rate limit', {
          status: 429,
          headers: {
            'x-ratelimit-remaining-requests': '0',
            'x-ratelimit-reset-requests': '1s',
          },
        })
      )
      .mockResolvedValueOnce(
        new Response('rate limit again', {
          status: 429,
        })
      )
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'x-ratelimit-remaining-requests': '10' }),
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  slug: 'acl-warranty-logbook-servicing-australia',
                  title: 'Logbook Servicing & ACL Warranty Rights for 4WD Owners',
                  description:
                    'Australian guide to logbook servicing, ATO GST invoices, 4WD suspension checks, and ACL consumer guarantees.',
                  readingMinutes: 5,
                  content:
                    '<h2>Logbook Servicing Without Voiding Warranty</h2><h2>ATO GST Invoices &amp; 4WD Suspension</h2><h2>Fleet Maintenance with Digital Vehicle Inspection (DVI)</h2><p>Full guide under Australian Consumer Law (ACL).</p>',
                }),
              },
            },
          ],
        }),
      })

    global.fetch = fetchMock as unknown as typeof fetch

    const result = await runDailyBlogPipeline({
      now: new Date('2026-12-05T06:00:00Z'),
      retryOptions: {
        jitterFn: () => 100,
        sleep: async (ms) => {
          sleepDurations.push(ms)
        },
      },
    })

    expect(result.dailyPublished).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(sleepDurations).toEqual([2100, 4100])
  })

  it('logs WRMS_PRO_ERR_429_OPENAI after exhausting 3 retries and blocks rapid triggers with WRMS_PRO_ERR_429_INTERNAL', async () => {
    const encryptedKey = encryptSecret('sk-exhaust-test-key')
    mocks.mockAppSettingFindMany.mockResolvedValue([
      { key: BLOG_AI_KEYS.AUTO_PUBLISH, value: 'true' },
      { key: BLOG_AI_KEYS.API_KEY, value: encryptedKey },
      { key: BLOG_AI_KEYS.BASE_URL, value: 'https://api.openai.com/v1' },
      { key: BLOG_AI_KEYS.MODEL, value: 'gpt-4o-mini' },
    ])
    mocks.mockFindFirstPost.mockResolvedValue(null)
    mocks.mockFindManyPosts.mockResolvedValue([])
    mocks.mockAppSettingUpsert.mockResolvedValue({})

    const fetchMock = vi
      .fn()
      .mockImplementation(async () => new Response('too many requests', { status: 429 }))
    global.fetch = fetchMock as unknown as typeof fetch

    const sleepCalls: number[] = []
    await expect(
      generateAndPublishOrgBlogPost('org-429', {
        now: new Date('2026-12-05T06:00:00Z'),
        force: true,
        requireAutoPublishEnabled: false,
        trigger: 'manual',
        retryOptions: {
          jitterFn: () => 50,
          sleep: async (ms) => {
            sleepCalls.push(ms)
          },
        },
      })
    ).rejects.toThrow(WRMS_PRO_ERR_429_OPENAI)

    // 1 initial attempt + 3 retries = 4 calls, waits ~2s, 4s, 8s
    expect(fetchMock).toHaveBeenCalledTimes(4)
    expect(sleepCalls).toEqual([2050, 4050, 8050])

    // Immediate manual retry inside cooldown returns WRMS_PRO_ERR_429_INTERNAL without hitting OpenAI
    fetchMock.mockClear()
    const lockedOutcome = await generateAndPublishOrgBlogPost('org-429', {
      now: new Date('2026-12-05T06:00:05Z'),
      force: true,
      requireAutoPublishEnabled: false,
      trigger: 'retry',
    })
    expect(lockedOutcome.published).toBe(false)
    expect(lockedOutcome.errorCode).toBe(WRMS_PRO_ERR_429_INTERNAL)
    expect(lockedOutcome.skippedReason).toContain(WRMS_PRO_ERR_429_INTERNAL)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('prevents concurrent runs on the same org cleanly with WRMS_PRO_ERR_429_INTERNAL', async () => {
    const encryptedKey = encryptSecret('sk-concurrent-key')
    mocks.mockAppSettingFindMany.mockResolvedValue([
      { key: BLOG_AI_KEYS.AUTO_PUBLISH, value: 'true' },
      { key: BLOG_AI_KEYS.API_KEY, value: encryptedKey },
      { key: BLOG_AI_KEYS.BASE_URL, value: 'https://api.openai.com/v1' },
      { key: BLOG_AI_KEYS.MODEL, value: 'gpt-4o-mini' },
    ])
    mocks.mockFindFirstPost.mockResolvedValue(null)
    mocks.mockFindManyPosts.mockResolvedValue([])
    mocks.mockCreatePost.mockResolvedValue({ id: 'post-conc-1' })

    let releaseFetch!: () => void
    const firstFetchGate = new Promise<void>((resolve) => {
      releaseFetch = resolve
    })

    const fetchMock = vi.fn().mockImplementationOnce(async () => {
      await firstFetchGate
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  slug: 'concurrent-lock-verified',
                  title: 'Workshop DVI Guide',
                  description: 'Digital Vehicle Inspection guide for Australian workshops.',
                  readingMinutes: 4,
                  content: '<h2>DVI Overview</h2><p>Clean report.</p>',
                }),
              },
            },
          ],
        }),
      }
    })
    global.fetch = fetchMock as unknown as typeof fetch

    const p1 = generateAndPublishOrgBlogPost('org-lock', {
      now: new Date('2026-12-05T06:00:00Z'),
      force: true,
      requireAutoPublishEnabled: false,
      trigger: 'cron',
    })
    // Wait a microtask tick so p1 enters fetch and holds the lock
    await new Promise((r) => setTimeout(r, 15))

    const p2 = await generateAndPublishOrgBlogPost('org-lock', {
      now: new Date('2026-12-05T06:00:01Z'),
      force: true,
      requireAutoPublishEnabled: false,
      trigger: 'manual',
    })

    expect(p2.published).toBe(false)
    expect(p2.errorCode).toBe(WRMS_PRO_ERR_429_INTERNAL)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    releaseFetch()
    const res1 = await p1
    expect(res1.published).toBe(true)
    expect(BlogAutomationError).toBeDefined()
  })

  it('enforces Australian SEO themes, ACL compliance, and structural rules in the AI system prompt', () => {
    expect(WRMS_BLOG_AI_SYSTEM_PROMPT).toContain('WRMS Pro')
    expect(WRMS_BLOG_AI_SYSTEM_PROMPT).toContain('logbook servicing')
    expect(WRMS_BLOG_AI_SYSTEM_PROMPT).toContain('ATO GST invoices')
    expect(WRMS_BLOG_AI_SYSTEM_PROMPT).toContain('4WD suspension')
    expect(WRMS_BLOG_AI_SYSTEM_PROMPT).toContain('fleet maintenance')
    expect(WRMS_BLOG_AI_SYSTEM_PROMPT).toContain('Digital Vehicle Inspection (DVI)')
    expect(WRMS_BLOG_AI_SYSTEM_PROMPT).toContain('Australian Consumer Law (ACL)')
    expect(WRMS_BLOG_AI_SYSTEM_PROMPT).toContain('160 characters')
    expect(WRMS_BLOG_AI_SYSTEM_PROMPT).toContain('3 to 4 structured <h2> subheadings')
  })

  it('wires publishBlogCron into cronTasks and instrumentation and auto-promotes due scheduled posts', () => {
    const cronTasksSrc = readFileSync(join(process.cwd(), 'src/cronTasks.ts'), 'utf8')
    const instrSrc = readFileSync(join(process.cwd(), 'src/instrumentation.ts'), 'utf8')
    const blogLibSrc = readFileSync(join(process.cwd(), 'src/lib/blog.ts'), 'utf8')
    const workflowSrc = readFileSync(join(process.cwd(), '.github/workflows/blog-cron.yml'), 'utf8')

    expect(cronTasksSrc).toContain("export { publishBlogCron } from './lib/cron/publish-blog'")
    expect(instrSrc).toContain('publishBlogCron()')
    expect(blogLibSrc).toContain("status: 'scheduled'")
    expect(blogLibSrc).toContain('scheduledFor: { lte: now }')
    expect(workflowSrc).toContain('/api/cron/publish-blog')
    expect(workflowSrc).toContain('workflow_dispatch')
    expect(workflowSrc).not.toContain('exit 0')
  })

  it('rejects empty CRON_SECRET with 401 and returns { published, generated, skipped } idempotently', async () => {
    const prevSecret = process.env.CRON_SECRET
    delete process.env.CRON_SECRET
    try {
      const noSecretRes = await POST(
        new Request('https://www.wrmspro.com.au/api/cron/publish-blog', {
          method: 'POST',
        })
      )
      expect(noSecretRes.status).toBe(401)
    } finally {
      process.env.CRON_SECRET = prevSecret
    }

    mocks.mockFindManyOrgs.mockResolvedValue([{ id: 'org-1', name: 'Sydney Auto Works' }])
    // First call finds 1 due scheduled post; second call finds 0 due; future posts never match lte: now
    mocks.mockUpdateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 })
    mocks.mockAppSettingFindMany.mockResolvedValue([])

    const firstRes = await POST(
      new Request('https://www.wrmspro.com.au/api/cron/publish-blog', {
        method: 'POST',
        headers: { authorization: 'Bearer super-secret-cron-token' },
      })
    )
    expect(firstRes.status).toBe(200)
    const firstBody = (await firstRes.json()) as {
      published: number
      generated: number
      skipped: number
      reason?: string
    }
    expect(firstBody.published).toBe(1)
    expect(firstBody.generated).toBe(0)
    expect(firstBody.skipped).toBe(1)
    expect(firstBody.reason).toMatch(/auto-publish is disabled/i)
    expect(mocks.mockUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'scheduled',
          scheduledFor: { lte: expect.any(Date) },
        }),
        data: expect.objectContaining({ status: 'published' }),
      })
    )

    const secondRes = await POST(
      new Request('https://www.wrmspro.com.au/api/cron/publish-blog', {
        method: 'POST',
        headers: { authorization: 'Bearer super-secret-cron-token' },
      })
    )
    expect(secondRes.status).toBe(200)
    const secondBody = (await secondRes.json()) as { published: number; generated: number }
    expect(secondBody.published).toBe(0)
    expect(secondBody.generated).toBe(0)
    expect(mocks.mockCreatePost).not.toHaveBeenCalled()
  })
})
