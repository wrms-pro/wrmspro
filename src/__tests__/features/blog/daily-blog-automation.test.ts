import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  mockUpdateMany: vi.fn(),
  mockFindFirstPost: vi.fn(),
  mockFindManyPosts: vi.fn(),
  mockCreatePost: vi.fn(),
  mockFindFirstOrg: vi.fn(),
  mockFindManyOrgs: vi.fn(),
}))

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn(async (_orgId: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      blogPost: {
        updateMany: mocks.mockUpdateMany,
        findFirst: mocks.mockFindFirstPost,
        findMany: mocks.mockFindManyPosts,
        create: mocks.mockCreatePost,
      },
    })
  ),
  withPlatformScope: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: {
    blogPost: {
      updateMany: mocks.mockUpdateMany,
      findFirst: mocks.mockFindFirstPost,
      findMany: mocks.mockFindManyPosts,
      create: mocks.mockCreatePost,
    },
    organization: {
      findUnique: vi.fn(),
      findFirst: mocks.mockFindFirstOrg,
      findMany: mocks.mockFindManyOrgs,
    },
  },
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

import { GET, POST } from '@/app/api/cron/publish-blog/route'
import { DAILY_WRMS_BLOG_TOPICS, runDailyBlogPipeline } from '@/features/blog/Lib/dailyBlogQueue'
import { CRON_JOBS } from '@/lib/cron/jobs'

describe('WRMS Pro Rebranded Blog & Daily 24h Automation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.CRON_SECRET = 'super-secret-cron-token'
  })

  it('registers a 24h publish-blog cron job and ensures clean WRMS Pro branding', () => {
    expect(CRON_JOBS['publish-blog']).toBeDefined()
    expect(CRON_JOBS['publish-blog'].schedule).toBe('0 6 * * *')

    for (const topic of DAILY_WRMS_BLOG_TOPICS) {
      const combined =
        `${topic.title} ${topic.description} ${topic.content} ${topic.author}`.toLowerCase()
      expect(combined).not.toContain('torqvoice')
      expect(topic.coverImage).toMatch(/^\/images\/blog\//)
    }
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

  it('publishes scheduled due posts and one new daily post when authorized', async () => {
    mocks.mockFindManyOrgs.mockResolvedValue([{ id: 'org-flagship' }])
    mocks.mockUpdateMany.mockResolvedValue({ count: 1 })
    mocks.mockFindFirstPost.mockResolvedValueOnce(null).mockResolvedValueOnce(null)
    mocks.mockFindFirstOrg.mockResolvedValue({ id: 'org-flagship' })
    mocks.mockFindManyPosts.mockResolvedValue([])
    mocks.mockCreatePost.mockResolvedValue({ id: 'post-daily-1' })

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
      publishedSlug: string
    }
    expect(body.success).toBe(true)
    expect(body.scheduledPublished).toBe(1)
    expect(body.dailyPublished).toBe(1)
    expect(body.publishedSlug).toBe(DAILY_WRMS_BLOG_TOPICS[0].slug)
    expect(mocks.mockCreatePost).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizationId: 'org-flagship',
          status: 'published',
          publishedAt: expect.any(Date),
        }),
      })
    )
  })

  it('enforces the 24-hour interval so duplicate triggers on the same day do not double-post', async () => {
    mocks.mockFindManyOrgs.mockResolvedValue([{ id: 'org-flagship' }])
    mocks.mockFindFirstOrg.mockResolvedValue({ id: 'org-flagship' })
    mocks.mockUpdateMany.mockResolvedValue({ count: 0 })
    mocks.mockFindFirstPost.mockResolvedValueOnce({
      slug: DAILY_WRMS_BLOG_TOPICS[0].slug,
    })

    const result = await runDailyBlogPipeline({ now: new Date('2026-12-03T10:00:00Z') })
    expect(result.dailyPublished).toBe(0)
    expect(result.publishedSlug).toBeNull()
    expect(mocks.mockCreatePost).not.toHaveBeenCalled()
  })
})
