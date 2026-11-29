import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))

vi.mock('@/lib/cached-user', () => ({
  getCachedUserFlags: vi.fn(),
}))

vi.mock('@/lib/db', () => {
  const mockDbObj: any = {
    blogPost: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      groupBy: vi.fn().mockResolvedValue([{ status: 'published', _count: 1 }]),
    },
    blogCategory: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
    },
    $executeRaw: vi.fn().mockResolvedValue(1),
    $transaction: vi.fn((cb: any) => (typeof cb === 'function' ? cb(mockDbObj) : Promise.all(cb))),
  }
  return { db: mockDbObj }
})

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
}))

import {
  listAdminBlogPosts,
  saveBlogPost,
  deleteBlogPost,
  publishBlogPost,
  autoPublishDayOneBlogPost,
} from '@/features/blog/Actions/blogActions'
import { getCachedSession, getCachedMembership } from '@/lib/cached-session'
import { getCachedUserFlags } from '@/lib/cached-user'
import { db } from '@/lib/db'

const mockGetCachedSession = vi.mocked(getCachedSession)
const mockGetCachedMembership = vi.mocked(getCachedMembership)
const mockGetCachedUserFlags = vi.mocked(getCachedUserFlags)
const mockDb = vi.mocked(db)

describe('Blog Management in Admin Panel & Server Authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockDb.user.findUnique.mockResolvedValue({ isSuperAdmin: false, emailVerified: true } as any)
  })

  describe('Non-admin workshop user isolation (403 block)', () => {
    beforeEach(() => {
      // Standard technician / workshop member (NOT owner, NOT admin, NOT superAdmin)
      mockGetCachedSession.mockResolvedValue({
        user: { id: 'tech-1', email: 'tech@workshop.com.au', name: 'Workshop Technician' },
        session: { id: 's1', activeOrganizationId: 'org-1' },
      } as any)
      mockGetCachedMembership.mockResolvedValue({
        userId: 'tech-1',
        organizationId: 'org-1',
        role: 'member',
        customRole: { isAdmin: false, permissions: [] },
      } as any)
      mockGetCachedUserFlags.mockResolvedValue({
        isSuperAdmin: false,
        emailVerified: true,
      } as any)
    })

    it('rejects listing blog posts for non-admin workshop members', async () => {
      const res = await listAdminBlogPosts()
      expect(res.success).toBe(false)
      expect(res.error).toMatch(/insufficient permissions|unauthorized/i)
    })

    it('rejects saving or creating blog posts for non-admin workshop members', async () => {
      const res = await saveBlogPost({
        title: 'Unauthorized Post',
        content: '<p>Content</p>',
      })
      expect(res.success).toBe(false)
      expect(res.error).toMatch(/insufficient permissions|unauthorized/i)
      expect(mockDb.blogPost.create).not.toHaveBeenCalled()
    })

    it('rejects deleting blog posts for non-admin workshop members', async () => {
      const res = await deleteBlogPost('post-123')
      expect(res.success).toBe(false)
      expect(res.error).toMatch(/insufficient permissions|unauthorized/i)
      expect(mockDb.blogPost.delete).not.toHaveBeenCalled()
    })

    it('rejects publishing blog posts for non-admin workshop members', async () => {
      const res = await publishBlogPost('post-123', true)
      expect(res.success).toBe(false)
      expect(res.error).toMatch(/insufficient permissions|unauthorized/i)
    })
  })

  describe('Admin and Super Admin authorization', () => {
    beforeEach(() => {
      mockGetCachedSession.mockResolvedValue({
        user: { id: 'admin-1', email: 'admin@wrmspro.com.au', name: 'Super Administrator' },
        session: { id: 's1', activeOrganizationId: 'org-admin' },
      } as any)
      mockGetCachedMembership.mockResolvedValue({
        userId: 'admin-1',
        organizationId: 'org-admin',
        role: 'owner',
        customRole: { isAdmin: true, permissions: [] },
      } as any)
      mockGetCachedUserFlags.mockResolvedValue({
        isSuperAdmin: true,
        emailVerified: true,
      } as any)
    })

    it('allows administrators to list posts and returns data', async () => {
      mockDb.blogPost.findMany.mockResolvedValue([
        {
          id: 'p1',
          title: 'Article 1',
          slug: 'article-1',
          description: 'Desc',
          coverImage: null,
          author: 'WRMS Pro',
          status: 'published',
          publishedAt: new Date(),
          scheduledFor: null,
          readingMinutes: 3,
          category: null,
          tags: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ] as any)
      mockDb.blogPost.count.mockResolvedValue(1)

      const res = await listAdminBlogPosts()
      expect(res.success).toBe(true)
      expect(res.data?.items).toHaveLength(1)
      expect(res.data?.items[0].title).toBe('Article 1')
    })
  })

  describe('Day-One Automation', () => {
    it('automatically publishes SEO-optimized starter article with featured image if organization has 0 posts', async () => {
      mockDb.blogPost.count.mockResolvedValue(0)
      mockDb.blogPost.findFirst.mockResolvedValue(null)
      mockDb.blogPost.create.mockResolvedValue({
        id: 'starter-post-1',
        title: '5 Ways Workshop Management Software Grows Your Business',
        slug: 'grow-your-auto-repair-business-with-modern-workshop-software',
        coverImage: '/images/blog/day-one-automation.png',
      } as any)

      const res = await autoPublishDayOneBlogPost('org-new', 'Sydney Auto Care')
      expect(res.success).toBe(true)
      expect(res.id).toBe('starter-post-1')
      expect(mockDb.blogPost.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            organizationId: 'org-new',
            title: '5 Ways Workshop Management Software Grows Your Business',
            slug: 'grow-your-auto-repair-business-with-modern-workshop-software',
            coverImage: '/images/blog/day-one-automation.png',
            status: 'published',
            readingMinutes: 4,
            author: 'Sydney Auto Care Team',
            description: expect.stringContaining('workshop management software'),
            content: expect.stringContaining('digital vehicle inspections'),
          }),
        })
      )
    })

    it('skips day-one post creation if organization already has posts', async () => {
      mockDb.blogPost.count.mockResolvedValue(3)

      const res = await autoPublishDayOneBlogPost('org-existing', 'Existing Workshop')
      expect(res.success).toBe(true)
      expect(mockDb.blogPost.create).not.toHaveBeenCalled()
    })
  })
})
