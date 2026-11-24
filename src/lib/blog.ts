import { readFile, readdir } from 'fs/promises'
import { join } from 'path'

/**
 * File-backed blog posts.
 *
 * Markdown files on disk rather than rows in the database, deliberately:
 *
 * - Posts are reviewed the same way code is. A drafting script can open a
 *   pull request, and a person reads it before it is public. Google's spam
 *   policy on scaled content abuse is aimed squarely at sites that publish
 *   generated pages without that step, and the penalty is site-wide, so the
 *   review gate is the feature rather than an inconvenience.
 * - Every post is in git, so a bad edit is recoverable and every change has
 *   an author and a date.
 * - Nothing to migrate, no admin screen to build, and the marketing site keeps
 *   working if the database is down.
 *
 * Frontmatter is parsed here rather than with gray-matter: the field set is
 * small and fixed, and it saves a dependency.
 */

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

/** 200 wpm is the usual reading estimate; close enough to be useful, honest enough not to promise precision. */
function readingMinutes(body: string): number {
  const words = body.trim().split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 200))
}

function toPost(fileName: string, raw: string): BlogPost {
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
  }
}

/** Published posts, newest first. Drafts never reach the site or the sitemap. */
export async function getPosts(): Promise<BlogPost[]> {
  let files: string[]
  try {
    files = await readdir(BLOG_DIR)
  } catch {
    return []
  }

  const posts = await Promise.all(
    files
      .filter((f) => f.endsWith('.md'))
      .map(async (f) => toPost(f, await readFile(join(BLOG_DIR, f), 'utf8')))
  )

  return posts.filter((p) => !p.draft).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
}

export async function getPost(slug: string): Promise<BlogPost | null> {
  const posts = await getPosts()
  return posts.find((p) => p.slug === slug) ?? null
}
