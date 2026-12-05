import { render } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'

vi.mock('@/lib/blog', () => ({
  getPost: vi.fn(),
  getPosts: vi.fn().mockResolvedValue([]),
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

import BlogPostPage, { generateMetadata } from '@/app/(public)/blog/[slug]/page'
import { getPost, getPosts } from '@/lib/blog'
import { autoPublishDayOneBlogPost } from '@/features/blog/Actions/blogActions'
import {
  convertInternalLinkPlaceholders,
  extractBlogFaqs,
} from '@/features/blog/Lib/blogSeoHelpers'
import { sanitizeHtml } from '@/features/blog/Lib/sanitizeHtml'
import { faqSchema } from '@/lib/seo'
import robots from '@/app/robots'
import { db } from '@/lib/db'

const mockGetPost = vi.mocked(getPost)
const mockGetPosts = vi.mocked(getPosts)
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

  describe('Internal Link Placeholder Conversion & FAQPage Schema Injection', () => {
    it('converts bracketed [Internal Link: ...] placeholders to real WRMS Pro SEO links safely through sanitizeHtml', () => {
      const raw = `
        <p>[Internal Link: Explore WRMS Pro ATO-Compliant Billing and Invoicing software]</p>
        <p>[Internal Link: Explore WRMS Pro Digital Vehicle Inspection (DVI) and servicing features]</p>
        <p>[Internal Link: Discover WRMS Pro Fleet Maintenance and Corporate Portal tools]</p>
      `
      const converted = sanitizeHtml(convertInternalLinkPlaceholders(raw))
      expect(converted).not.toContain('[Internal Link:')
      expect(converted).toContain('href="/use-cases/billing-invoicing"')
      expect(converted).toContain('title="ATO-Compliant Workshop Billing Software"')
      expect(converted).toContain('href="/use-cases/servicing-inspections"')
      expect(converted).toContain('title="Digital Vehicle Inspection Compliance"')
      expect(converted).toContain('href="/use-cases/fleet-maintenance"')
      expect(converted).toContain('title="Fleet Maintenance Logbook Servicing"')
    })

    it('extracts 3 FAQ Q&As from article HTML and injects valid FAQPage JSON-LD in BlogPostPage', async () => {
      const contentWithFaqsAndLinks = `
        <h2>ATO GST Tax Invoices</h2>
        <p>[Internal Link: Explore WRMS Pro ATO-Compliant Billing and Invoicing software]</p>
        <h2>Frequently Asked Questions</h2>
        <p><strong>Q:</strong> Does logbook servicing at an independent mechanic void a new-car warranty in Australia?</p>
        <p><strong>A:</strong> No. Under the Australian Consumer Law and ACCC guidelines, independent mechanics can perform logbook servicing Australia wide without voiding manufacturer warranties.</p>
        <p><strong>Q:</strong> What must an Australian workshop include on an ATO-compliant GST tax invoice?</p>
        <p><strong>A:</strong> Mechanics issuing tax invoices over $82.50 including GST must display the words "Tax Invoice", workshop identity, 11-digit ABN, and GST breakdown.</p>
        <p><strong>Q:</strong> How does Digital Vehicle Inspection (DVI) software help independent repairers comply?</p>
        <p><strong>A:</strong> Digital Vehicle Inspection (DVI) software captures timestamped technician checklists, tyre tread measurements, and fault photos linked directly to the rego and VIN.</p>
      `
      const extracted = extractBlogFaqs(contentWithFaqsAndLinks)
      expect(extracted).toHaveLength(3)
      const schema = faqSchema(extracted)
      expect(schema['@type']).toBe('FAQPage')
      expect(schema.mainEntity).toHaveLength(3)

      mockGetPost.mockResolvedValue({
        slug: 'logbook-servicing-australia-ato-gst-warranty',
        title: 'Logbook Servicing Australia: ATO GST & Warranty Guide',
        description:
          'Master logbook servicing Australia without voiding ACL statutory warranties or risking ATO GST invoice errors. Streamline your workshop today with WRMS Pro!',
        publishedAt: '2026-12-05T06:00:00.000Z',
        author: 'WRMS Pro Compliance Team',
        tags: ['logbook servicing', 'GST'],
        draft: false,
        readingMinutes: 5,
        content: contentWithFaqsAndLinks,
        coverImage: '/images/blog/gst-invoicing.svg',
      })
      mockGetPosts.mockResolvedValue([])

      const element = await BlogPostPage({
        params: Promise.resolve({ slug: 'logbook-servicing-australia-ato-gst-warranty' }),
      })
      const { container } = render(element)
      const scripts = Array.from(container.querySelectorAll('script[type="application/ld+json"]'))
      const faqScript = scripts.find((s) => s.textContent?.includes('"FAQPage"'))
      expect(faqScript).toBeDefined()
      const parsed = JSON.parse(faqScript?.textContent || '{}')
      expect(parsed['@type']).toBe('FAQPage')
      expect(parsed.mainEntity).toHaveLength(3)
      expect(container.querySelector('a[href="/use-cases/billing-invoicing"]')).not.toBeNull()
    })

    it('outputs GSC-compliant robots.txt without non-standard Host directive and ships the published SEO article', () => {
      const config = robots()
      expect(config.host).toBeUndefined()
      const rule = Array.isArray(config.rules) ? config.rules[0] : config.rules
      expect(rule.allow).toEqual(expect.arrayContaining(['/', '/blog/', '/use-cases/']))
      expect(config.sitemap).toContain('/sitemap.xml')

      const articlePath = join(
        process.cwd(),
        'content',
        'blog',
        'logbook-servicing-australia-ato-gst-warranty.md'
      )
      expect(existsSync(articlePath)).toBe(true)
      const md = readFileSync(articlePath, 'utf8')
      expect(md).toContain('href="/use-cases/billing-invoicing"')
      expect(md).toContain('href="/use-cases/servicing-inspections"')
      expect(md).toContain('href="/use-cases/fleet-maintenance"')
      expect(extractBlogFaqs(md)).toHaveLength(3)
    })
  })
})
