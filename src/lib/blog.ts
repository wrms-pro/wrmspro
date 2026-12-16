import { readFile, readdir } from 'fs/promises'
import { join } from 'path'
import { db } from '@/lib/db'

export type BlogPost = {
  slug: string
  title: string
  description: string
  publishedAt: string
  updatedAt?: string
  author: string
  tags: string[]
  draft: boolean
  readingMinutes: number
  content: string
  category?: string
  coverImage?: string
}

const BLOG_DIR = join(process.cwd(), 'content', 'blog')

function parseFrontmatter(raw: string): { data: Record<string, string>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw)
  if (!match) return { data: {}, body: raw }

  const data: Record<string, string> = {}
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':')
    if (idx === -1) continue
    const key = line.slice(0, idx).trim()
    let value = line.slice(idx + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    data[key] = value
  }
  return { data, body: match[2] }
}

function readingMinutes(body: string): number {
  const words = body.trim().split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 200))
}

function toFilePost(fileName: string, raw: string): BlogPost {
  const { data, body } = parseFrontmatter(raw)
  return {
    slug: fileName.replace(/\.md$/, ''),
    title: data.title ?? fileName,
    description: data.description ?? '',
    publishedAt: data.publishedAt ?? '1970-01-01',
    updatedAt: data.updatedAt || undefined,
    author: data.author ?? 'WRMS Pro',
    tags: data.tags
      ? data.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [],
    draft: data.draft === 'true',
    readingMinutes: readingMinutes(body),
    content: body,
    category: data.category || 'Workshop Operations',
    coverImage: data.coverImage || '/images/blog/day-one-automation.png',
  }
}

/**
 * Published posts, newest first. Queries live database first and merges with file posts.
 */
export async function getPosts(): Promise<BlogPost[]> {
  const postsMap = new Map<string, BlogPost>()

  // 1. Fetch from Database (skipped during build phase when DB is unavailable)
  if (process.env.NEXT_PHASE !== 'phase-production-build') {
    try {
      const now = new Date()
      // Auto-promote due scheduled posts on read in case serverless SSR containers
      // were frozen across the 06:00 Australia/Sydney cron tick.
      await db.blogPost
        .updateMany({
          where: {
            status: 'scheduled',
            scheduledFor: { lte: now },
          },
          data: {
            status: 'published',
            publishedAt: now,
          },
        })
        .catch(() => null)

      const dbPosts = await db.blogPost.findMany({
        where: {
          OR: [
            { status: 'published', publishedAt: { lte: now } },
            { status: 'scheduled', scheduledFor: { lte: now } },
          ],
        },
        orderBy: { publishedAt: 'desc' },
        include: {
          category: { select: { name: true } },
          tags: { include: { tag: { select: { name: true } } } },
        },
      })

      for (const p of dbPosts) {
        const effectivePublishedAt = p.publishedAt ?? p.scheduledFor ?? p.createdAt
        postsMap.set(p.slug, {
          slug: p.slug,
          title: p.title,
          description: p.description || '',
          publishedAt: effectivePublishedAt.toISOString(),
          updatedAt: p.updatedAt ? p.updatedAt.toISOString() : undefined,
          author: p.author || 'WRMS Pro',
          tags: p.tags.map((t) => t.tag.name),
          draft: false,
          readingMinutes: p.readingMinutes || readingMinutes(p.content),
          content: p.content,
          category: p.category?.name,
          coverImage: p.coverImage || undefined,
        })
      }
    } catch {
      // Database might be warming up or offline; continue to file fallback
    }
  }

  // 2. Fetch from Disk Files
  try {
    const files = await readdir(BLOG_DIR)
    const filePosts = await Promise.all(
      files
        .filter((f) => f.endsWith('.md'))
        .map(async (f) => toFilePost(f, await readFile(join(BLOG_DIR, f), 'utf8')))
    )

    for (const fp of filePosts) {
      if (!fp.draft && !postsMap.has(fp.slug)) {
        postsMap.set(fp.slug, fp)
      }
    }
  } catch {
    // Files directory not present
  }

  return Array.from(postsMap.values()).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
}

export async function getPost(slug: string): Promise<BlogPost | null> {
  // 1. Check Database (skipped during build phase when DB is unavailable)
  if (process.env.NEXT_PHASE !== 'phase-production-build') {
    try {
      const now = new Date()
      const dbPost = await db.blogPost.findFirst({
        where: {
          slug,
          OR: [
            { status: 'published', publishedAt: { lte: now } },
            { status: 'scheduled', scheduledFor: { lte: now } },
          ],
        },
        include: {
          category: { select: { name: true } },
          tags: { include: { tag: { select: { name: true } } } },
        },
      })

      if (dbPost) {
        if (dbPost.status === 'scheduled') {
          await db.blogPost
            .update({
              where: { id: dbPost.id },
              data: { status: 'published', publishedAt: now },
            })
            .catch(() => null)
        }
        const effectivePublishedAt = dbPost.publishedAt ?? dbPost.scheduledFor ?? dbPost.createdAt
        return {
          slug: dbPost.slug,
          title: dbPost.title,
          description: dbPost.description || '',
          publishedAt: effectivePublishedAt.toISOString(),
          updatedAt: dbPost.updatedAt ? dbPost.updatedAt.toISOString() : undefined,
          author: dbPost.author || 'WRMS Pro',
          tags: dbPost.tags.map((t) => t.tag.name),
          draft: false,
          readingMinutes: dbPost.readingMinutes || readingMinutes(dbPost.content),
          content: dbPost.content,
          category: dbPost.category?.name,
          coverImage: dbPost.coverImage || undefined,
        }
      }
    } catch {
      // DB fallback
    }
  }

  // 2. Check File
  try {
    const raw = await readFile(join(BLOG_DIR, `${slug}.md`), 'utf8')
    const fp = toFilePost(`${slug}.md`, raw)
    if (!fp.draft) return fp
  } catch {
    // Not found
  }

  return null
}
