import { describe, it, expect, vi, beforeEach } from 'vitest'
import { existsSync } from 'fs'
import { join } from 'path'

vi.mock('@/lib/blog', () => ({
  getPost: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: {
    blogPost: {
      count: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
    },
  },
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

import { generateMetadata } from '@/app/(public)/blog/[slug]/page'
import { getPost } from '@/lib/blog'
import { autoPublishDayOneBlogPost } from '@/features/blog/Actions/blogActions'
import { db } from '@/lib/db'

const mockGetPost = vi.mocked(getPost)
const mockDb = vi.mocked(db)

describe('Blog SEO Metadata & Day-One Automation Quality', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('generateMetadata OpenGraph & Twitter tags', () => {
    it('injects dynamic OpenGraph and Twitter images when coverImage is provided', async () => {
      mockGetPost.mockResolvedValue({
        slug: 'grow-your-auto-repair-business-with-modern-workshop-software',
        title: '5 Ways Workshop Management Software Grows Your Business',
        description:
          'Discover how modern workshop management software streamlines auto repair shop management, digital vehicle inspections, and invoicing to drive business growth.',
        publishedAt: '2026-11-29T10:00:00.000Z',
        author: 'WRMS Pro Editorial Team',
        tags: ['workshop software'],
        draft: false,
        readingMinutes: 4,
        content: '<h1>Content</h1>',
        coverImage: '/images/blog/day-one-automation.png',
      })

      const meta = await generateMetadata({
        params: Promise.resolve({
          slug: 'grow-your-auto-repair-business-with-modern-workshop-software',
        }),
      })

      expect(meta.title).toBe('5 Ways Workshop Management Software Grows Your Business')
      expect(meta.description).toContain('workshop management software')
      expect(meta.alternates?.canonical).toContain(
        '/blog/grow-your-auto-repair-business-with-modern-workshop-software'
      )

      // OpenGraph verification
      const og = meta.openGraph as any
      expect(og.title).toBe('5 Ways Workshop Management Software Grows Your Business')
      expect(og.images).toBeDefined()
      expect(og.images[0].url).toContain('/images/blog/day-one-automation.png')
      expect(og.images[0].width).toBe(1200)
      expect(og.images[0].height).toBe(630)
      expect(og.images[0].alt).toBe('5 Ways Workshop Management Software Grows Your Business')

      // Twitter card verification
      const twitter = meta.twitter as any
      expect(twitter.card).toBe('summary_large_image')
      expect(twitter.images[0]).toContain('/images/blog/day-one-automation.png')
    })

    it('falls back to DEFAULT_OG_IMAGE when post has no coverImage', async () => {
      mockGetPost.mockResolvedValue({
        slug: 'no-cover-post',
        title: 'Post Without Cover',
        description: 'A test description',
        publishedAt: '2026-11-29T10:00:00.000Z',
        author: 'WRMS Pro',
        tags: [],
        draft: false,
        readingMinutes: 2,
        content: '<p>Content</p>',
        coverImage: undefined,
      })

      const meta = await generateMetadata({
        params: Promise.resolve({ slug: 'no-cover-post' }),
      })

      const og = meta.openGraph as any
      expect(og.images[0].url).toBe('/images/wrms_opengraph.png')
    })
  })

  describe('Day-One Article Quality & SEO Requirements', () => {
    it('generates an article satisfying all SEO keyword, length, and heading standards', async () => {
      mockDb.blogPost.count.mockResolvedValue(0)
      mockDb.blogPost.findFirst.mockResolvedValue(null)

      let createdData: any = null
      mockDb.blogPost.create.mockImplementation((args: any) => {
        createdData = args.data
        return Promise.resolve({ id: 'day-one-id', ...args.data })
      })

      const res = await autoPublishDayOneBlogPost('org-seo-test', 'Apex Mechanics')
      expect(res.success).toBe(true)
      expect(createdData).not.toBeNull()

      // 1. Title under 60 characters
      expect(createdData.title.length).toBeLessThanOrEqual(60)
      expect(createdData.title).toBe('5 Ways Workshop Management Software Grows Your Business')

      // 2. Meta description under 160 characters
      expect(createdData.description.length).toBeLessThanOrEqual(160)
      expect(createdData.description.length).toBeGreaterThan(50)

      // 3. Target keywords naturally included
      const textToSearch =
        `${createdData.title} ${createdData.description} ${createdData.content}`.toLowerCase()
      expect(textToSearch).toContain('workshop management software')
      expect(textToSearch).toContain('auto repair shop management')
      expect(textToSearch).toContain('digital vehicle inspections')
      expect(textToSearch).toContain('workshop invoicing software')
      expect(textToSearch).toContain('automotive business growth')

      // 4. Content structure requirements
      expect(createdData.content).toContain(
        '<h1>5 Ways Workshop Management Software Grows Your Business</h1>'
      )
      expect(createdData.content).toContain('<h2>1. Go Digital with Vehicle Inspections</h2>')
      expect(createdData.content).toContain('<h2>2. Streamline Invoicing and Get Paid Faster</h2>')
      expect(createdData.content).toContain(
        '<h2>3. Improve Customer Retention with Automated Reminders</h2>'
      )
      expect(createdData.content).toContain('<h2>4. Track Inventory and Stop Parts Leakage</h2>')
      expect(createdData.content).toContain(
        '<h2>Accelerate Your Workshop Growth with WRMS Pro</h2>'
      )
      expect(createdData.content).toContain('href="/auth/sign-up"')

      // 5. Featured image
      expect(createdData.coverImage).toBe('/images/blog/day-one-automation.png')
      const localImagePath = join(
        process.cwd(),
        'public',
        'images',
        'blog',
        'day-one-automation.png'
      )
      expect(existsSync(localImagePath)).toBe(true)
    })
  })
})
