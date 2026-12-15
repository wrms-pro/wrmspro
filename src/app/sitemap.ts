import type { MetadataRoute } from 'next'
import { SITE_URL, absoluteUrl } from '@/lib/seo'
import { getPosts } from '@/lib/blog'
import { source as docsSource } from '@/features/docs/lib/source'

export const dynamic = 'force-dynamic'
export const revalidate = 0

/**
 * Only pages a stranger can open and that are worth a search result.
 *
 * Deliberately absent:
 * - /auth/* -- sign-in and sign-up pages carry no information for a searcher,
 *   and indexing them competes with the pages that do.
 * - /share/* and /portal/* -- these are per-customer links containing someone
 *   else's invoice or vehicle history. robots.ts already disallows the share
 *   routes; listing them in a sitemap would undo that.
 * - Every authenticated route, which a crawler cannot reach anyway.
 *
 * `lastModified` is real: for posts it comes from the file's own frontmatter
 * rather than the build clock, so it does not claim every page changed on
 * every deploy.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = await getPosts()
  const newestPost = posts[0]?.updatedAt ?? posts[0]?.publishedAt
  const defaultLastModified = newestPost
    ? new Date(newestPost)
    : new Date('2026-12-07T00:00:00.000Z')

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: SITE_URL, lastModified: defaultLastModified, changeFrequency: 'weekly', priority: 1 },
    {
      url: absoluteUrl('/use-cases'),
      lastModified: defaultLastModified,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: absoluteUrl('/use-cases/independent-mechanics'),
      lastModified: defaultLastModified,
      changeFrequency: 'monthly',
      priority: 0.85,
    },
    {
      url: absoluteUrl('/use-cases/auto-repair-workshops'),
      lastModified: defaultLastModified,
      changeFrequency: 'monthly',
      priority: 0.85,
    },
    {
      url: absoluteUrl('/use-cases/multi-bay-workshops'),
      lastModified: defaultLastModified,
      changeFrequency: 'monthly',
      priority: 0.85,
    },
    {
      url: absoluteUrl('/use-cases/large-service-centres'),
      lastModified: defaultLastModified,
      changeFrequency: 'monthly',
      priority: 0.85,
    },
    {
      url: absoluteUrl('/use-cases/tyre-shops'),
      lastModified: defaultLastModified,
      changeFrequency: 'monthly',
      priority: 0.85,
    },
    {
      url: absoluteUrl('/use-cases/parts-inventory-management'),
      lastModified: defaultLastModified,
      changeFrequency: 'monthly',
      priority: 0.85,
    },
    {
      url: absoluteUrl('/use-cases/fleet-maintenance'),
      lastModified: defaultLastModified,
      changeFrequency: 'monthly',
      priority: 0.85,
    },
    {
      url: absoluteUrl('/use-cases/customer-management'),
      lastModified: defaultLastModified,
      changeFrequency: 'monthly',
      priority: 0.85,
    },
    {
      url: absoluteUrl('/use-cases/servicing-inspections'),
      lastModified: defaultLastModified,
      changeFrequency: 'monthly',
      priority: 0.85,
    },
    {
      url: absoluteUrl('/use-cases/billing-invoicing'),
      lastModified: defaultLastModified,
      changeFrequency: 'monthly',
      priority: 0.85,
    },
    {
      url: absoluteUrl('/pricing'),
      lastModified: defaultLastModified,
      changeFrequency: 'monthly',
      priority: 0.9,
    },
    {
      url: absoluteUrl('/blog'),
      lastModified: defaultLastModified,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: absoluteUrl('/contact'),
      lastModified: defaultLastModified,
      changeFrequency: 'yearly',
      priority: 0.5,
    },
    {
      url: absoluteUrl('/terms'),
      lastModified: defaultLastModified,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: absoluteUrl('/privacy'),
      lastModified: defaultLastModified,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ]

  const postRoutes: MetadataRoute.Sitemap = posts.map((post) => ({
    url: absoluteUrl(`/blog/${post.slug}`),
    lastModified: new Date(post.updatedAt ?? post.publishedAt),
    changeFrequency: 'yearly',
    priority: 0.7,
  }))

  // The documentation: every page, the section overviews weighted above the
  // articles inside them.
  const docsRoutes: MetadataRoute.Sitemap = docsSource.getPages().map((page) => ({
    url: absoluteUrl(page.url),
    lastModified: defaultLastModified,
    changeFrequency: 'monthly',
    priority: page.url === '/docs' ? 0.8 : page.url.split('/').length <= 3 ? 0.6 : 0.5,
  }))

  return [...staticRoutes, ...postRoutes, ...docsRoutes]
}
