import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { AuthLogo } from '@/components/auth-logo'
import { getPosts } from '@/lib/blog'
import { SITE_NAME, absoluteUrl, breadcrumbSchema, jsonLd, DEFAULT_OG_IMAGE } from '@/lib/seo'
import { COMPANY } from '@/lib/company'

// Force server-side rendering at request time so the database is never
// queried during the Amplify build phase (no DB available at build time).
export const dynamic = 'force-dynamic'

const TITLE = 'WRMS Pro Workshop Management Journal'
const DESCRIPTION =
  'Australian automotive workshop guides covering digital vehicle inspections, GST/ATO invoicing, fleet servicing, parts inventory control, and bay profitability.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: absoluteUrl('/blog') },
  openGraph: {
    images: [DEFAULT_OG_IMAGE],
    type: 'website',
    title: `${TITLE} | ${SITE_NAME}`,
    description: DESCRIPTION,
    url: absoluteUrl('/blog'),
  },
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export default async function BlogIndexPage() {
  const posts = await getPosts()

  return (
    <div className="min-h-screen bg-background text-foreground">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd(
            breadcrumbSchema([
              { name: 'Home', path: '/' },
              { name: 'Blog', path: '/blog' },
            ])
          ),
        }}
      />

      <header className="border-b border-border">
        <nav className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            aria-label={`${SITE_NAME} home`}
            className="flex items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
          >
            <AuthLogo alt={SITE_NAME} />
          </Link>
          <Link
            href="/"
            className="rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
          >
            Back to site
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-brand/25 bg-brand/10 px-3 py-1 text-xs font-medium text-brand-text">
          WRMS Pro · Australian Workshop Resource Hub
        </div>
        <h1 className="text-balance text-4xl font-extrabold tracking-tight sm:text-5xl">{TITLE}</h1>
        <p className="mt-5 max-w-2xl text-pretty text-lg leading-relaxed text-muted-foreground">
          {DESCRIPTION}
        </p>

        {posts.length === 0 ? (
          <div className="mt-16 rounded-2xl border border-border bg-card p-8 text-center">
            <p className="text-base font-medium text-foreground">No posts yet.</p>
            <p className="mt-2 text-sm text-muted-foreground">
              New WRMS Pro workshop management articles are published automatically each day.
            </p>
          </div>
        ) : (
          <ul className="mt-14 space-y-4">
            {posts.map((post) => (
              <li key={post.slug}>
                <Link
                  href={`/blog/${post.slug}`}
                  className="group block rounded-2xl border border-border bg-card p-7 transition-colors hover:border-brand/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
                    <span aria-hidden="true">·</span>
                    <span>{post.readingMinutes} min read</span>
                  </div>
                  <h2 className="mt-3 text-balance text-xl font-semibold transition-colors group-hover:text-brand-text sm:text-2xl">
                    {post.title}
                  </h2>
                  <p className="mt-2 text-pretty leading-relaxed text-muted-foreground">
                    {post.description}
                  </p>
                  {post.coverImage && (
                    <div className="relative mt-4 overflow-hidden rounded-xl border border-border">
                      <Image
                        src={post.coverImage}
                        alt={post.title}
                        width={400}
                        height={220}
                        unoptimized={
                          !post.coverImage.startsWith('/') &&
                          !post.coverImage.includes('unsplash.com')
                        }
                        className="w-full max-h-60 object-cover"
                      />
                    </div>
                  )}
                  {post.tags.length > 0 && (
                    <ul className="mt-4 flex flex-wrap gap-2">
                      {post.tags.map((tag) => (
                        <li
                          key={tag}
                          className="rounded-full border border-border bg-secondary px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
                        >
                          {tag}
                        </li>
                      ))}
                    </ul>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-14 text-sm text-muted-foreground">
          <a
            href="/blog/rss.xml"
            className="rounded-md underline underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
          >
            Subscribe by RSS
          </a>
        </p>
        <p className="mt-10 border-t border-border/40 pt-6 text-xs text-muted-foreground">
          © {new Date().getFullYear()} WRMS Pro · {COMPANY.address} ·{' '}
          <a href={`mailto:${COMPANY.email}`} className="underline underline-offset-2">
            {COMPANY.email}
          </a>
        </p>
      </main>
    </div>
  )
}
