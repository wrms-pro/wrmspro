import { existsSync } from 'node:fs'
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
import { DAILY_WRMS_BLOG_TOPICS, runDailyBlogPipeline } from '@/features/blog/Lib/dailyBlogQueue'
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
})
