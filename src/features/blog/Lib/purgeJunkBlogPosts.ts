import { db } from '@/lib/db'

const JUNK_TEXT_PATTERNS = [
  /torqvoice/i,
  /lorem ipsum/i,
  /placeholder post/i,
  /sample blog post/i,
  /test article/i,
  /^untitled$/i,
]

export function isJunkBlogPost(post: {
  slug: string
  title: string
  content: string
  author?: string | null
}): boolean {
  const combined = `${post.slug} ${post.title} ${post.author ?? ''} ${post.content}`
  if (JUNK_TEXT_PATTERNS.some((pattern) => pattern.test(combined))) {
    return true
  }
  const plainTextLength = post.content.replace(/<[^>]+>/g, ' ').trim().length
  return plainTextLength < 80
}

export type PurgeBlogResult = {
  deletedPosts: number
  deletedTags: number
  deletedMedia: number
}

/**
 * Idempotent cleanup for low-quality, duplicate, or legacy placeholder blog
 * posts. Strictly scoped to blog tables (`blog_tags_on_posts`, `blog_media`,
 * `blog_posts`); never touches customer, vehicle, invoice, or workshop rows.
 */
export async function purgeJunkBlogPosts(
  options: { mode?: 'junk-only' | 'all' } = {}
): Promise<PurgeBlogResult> {
  const mode = options.mode ?? 'junk-only'

  if (mode === 'all') {
    return db.$transaction(async (tx) => {
      const deletedTags = await tx.blogTagOnPost.deleteMany({})
      const deletedMedia = await tx.blogMedia.deleteMany({})
      const deletedPosts = await tx.blogPost.deleteMany({})
      return {
        deletedPosts: deletedPosts.count,
        deletedTags: deletedTags.count,
        deletedMedia: deletedMedia.count,
      }
    })
  }

  const posts = await db.blogPost.findMany({
    select: {
      id: true,
      organizationId: true,
      slug: true,
      title: true,
      content: true,
      author: true,
      updatedAt: true,
    },
    orderBy: { updatedAt: 'desc' },
    take: 1000,
  })

  if (posts.length === 0) {
    return { deletedPosts: 0, deletedTags: 0, deletedMedia: 0 }
  }

  const seenNormalizedTitles = new Set<string>()
  const junkIds: string[] = []

  for (const post of posts) {
    const normalizedTitle = post.title.trim().toLowerCase()
    const isDuplicateTitle =
      normalizedTitle.length > 0 &&
      seenNormalizedTitles.has(`${post.organizationId}:${normalizedTitle}`)

    if (isDuplicateTitle || isJunkBlogPost(post)) {
      junkIds.push(post.id)
      continue
    }

    if (normalizedTitle.length > 0) {
      seenNormalizedTitles.add(`${post.organizationId}:${normalizedTitle}`)
    }
  }

  if (junkIds.length === 0) {
    return { deletedPosts: 0, deletedTags: 0, deletedMedia: 0 }
  }

  return db.$transaction(async (tx) => {
    const deletedTags = await tx.blogTagOnPost.deleteMany({
      where: { postId: { in: junkIds } },
    })
    const deletedMedia = await tx.blogMedia.deleteMany({
      where: { postId: { in: junkIds } },
    })
    const deletedPosts = await tx.blogPost.deleteMany({
      where: { id: { in: junkIds } },
    })
    return {
      deletedPosts: deletedPosts.count,
      deletedTags: deletedTags.count,
      deletedMedia: deletedMedia.count,
    }
  })
}
