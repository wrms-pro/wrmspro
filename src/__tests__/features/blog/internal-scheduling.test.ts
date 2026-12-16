import { beforeEach, describe, expect, it, vi } from 'vitest'

const { dbMocks } = vi.hoisted(() => ({
  dbMocks: {
    updateMany: vi.fn(),
    findMany: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
  },
}))

vi.mock('@/lib/db', () => ({
  db: {
    blogPost: dbMocks,
  },
}))

import { getPost, getPosts } from '@/lib/blog'

describe('Internal Blog Scheduling (Database Query Promotion)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    dbMocks.updateMany.mockResolvedValue({ count: 0 })
    dbMocks.update.mockResolvedValue({})
  })

  it('treats due scheduled posts (scheduledFor = 1 minute ago) as published on getPosts and getPost', async () => {
    const oneMinuteAgo = new Date(Date.now() - 60_000)
    const dbRow = {
      id: 'post-due-1',
      slug: 'scheduled-au-gst-guide',
      title: 'Scheduled Australian GST Workshop Guide',
      description: 'Scheduled post that became due one minute ago.',
      content: '<p>Itemised GST invoices protect your Australian workshop.</p>',
      author: 'WRMS Pro Team',
      status: 'scheduled',
      scheduledFor: oneMinuteAgo,
      publishedAt: null,
      createdAt: oneMinuteAgo,
      updatedAt: oneMinuteAgo,
      readingMinutes: 2,
      coverImage: null,
      category: { name: 'Compliance' },
      tags: [{ tag: { name: 'GST' } }],
    }

    dbMocks.updateMany.mockResolvedValueOnce({ count: 1 })
    dbMocks.findMany.mockResolvedValueOnce([dbRow])

    const posts = await getPosts()

    expect(dbMocks.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'scheduled',
          scheduledFor: { lte: expect.any(Date) },
        }),
        data: expect.objectContaining({ status: 'published' }),
      })
    )
    expect(dbMocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { status: 'published', publishedAt: { lte: expect.any(Date) } },
            { status: 'scheduled', scheduledFor: { lte: expect.any(Date) } },
          ],
        },
      })
    )
    const found = posts.find((p) => p.slug === 'scheduled-au-gst-guide')
    expect(found).toBeDefined()
    expect(found?.draft).toBe(false)
    expect(found?.publishedAt).toBe(oneMinuteAgo.toISOString())

    dbMocks.findFirst.mockResolvedValueOnce(dbRow)
    const single = await getPost('scheduled-au-gst-guide')
    expect(single?.slug).toBe('scheduled-au-gst-guide')
    expect(dbMocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'post-due-1' },
        data: expect.objectContaining({ status: 'published' }),
      })
    )
  })
})
