import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { AuthLogo } from '@/components/auth-logo'
import { getPosts } from '@/lib/blog'
import { SITE_NAME, absoluteUrl, breadcrumbSchema, jsonLd, DEFAULT_OG_IMAGE } from '@/lib/seo'
import { SITE_CONTACT } from '@/lib/site-contact'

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
        <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            aria-label={`${SITE_NAME} home`}
            className="flex items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
          >
            <AuthLogo alt={SITE_NAME} />
          </Link>
          <div className="flex items-center gap-4">
            <Link
              href="/pricing"
              className="hidden text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline-block"
            >
              Pricing
            </Link>
            <Link
              href="/"
              className="rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
            >
              Back to site
            </Link>
          </div>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-brand/25 bg-brand/10 px-3 py-1 text-xs font-medium text-brand-text">
          WRMS Pro · Australian Workshop Resource Hub
        </div>
        <h1 className="max-w-3xl text-balance text-4xl font-extrabold tracking-tight sm:text-5xl">
          {TITLE}
        </h1>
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
          <ul className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {posts.map((post) => {
              const coverSrc = post.coverImage || '/images/blog/dvi-inspections.svg'
              const isUnoptimized =
                coverSrc.endsWith('.svg') ||
                (!coverSrc.startsWith('/') && !coverSrc.includes('unsplash.com'))
              return (
                <li key={post.slug} className="flex">
                  <Link
                    href={`/blog/${post.slug}`}
                    className="group flex w-full flex-col overflow-hidden rounded-2xl border border-border bg-card transition-all hover:border-brand/40 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                  >
                    <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-border bg-muted/40">
                      <Image
                        src={coverSrc}
                        alt={post.title}
                        width={600}
                        height={338}
                        sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 360px"
                        unoptimized={isUnoptimized}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    </div>
                    <div className="flex flex-1 flex-col p-6">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                        {post.category && (
                          <span className="rounded-full border border-brand/25 bg-brand/10 px-2.5 py-0.5 font-medium text-brand-text">
                            {post.category}
                          </span>
                        )}
                        <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
                        <span aria-hidden="true">·</span>
                        <span>{post.readingMinutes} min read</span>
                      </div>
                      <h2 className="mt-3 text-balance text-lg font-semibold leading-snug transition-colors group-hover:text-brand-text">
                        {post.title}
                      </h2>
                      <p className="mt-2 line-clamp-3 flex-1 text-pretty text-sm leading-relaxed text-muted-foreground">
                        {post.description}
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-4">
                        <span className="text-xs font-medium text-muted-foreground">
                          {post.author}
                        </span>
                        {post.tags.length > 0 && (
                          <ul className="flex flex-wrap gap-1.5">
                            {post.tags.slice(0, 2).map((tag) => (
                              <li
                                key={tag}
                                className="rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
                              >
                                {tag}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </Link>
                </li>
              )
            })}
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
          © {new Date().getFullYear()} {SITE_CONTACT.companyName} ·{' '}
          {SITE_CONTACT.address.singleLine} ·{' '}
          <a href={SITE_CONTACT.phoneHref} className="underline underline-offset-2">
            {SITE_CONTACT.phone}
          </a>{' '}
          ·{' '}
          <a href={`mailto:${SITE_CONTACT.email}`} className="underline underline-offset-2">
            {SITE_CONTACT.email}
          </a>
        </p>
      </main>
    </div>
  )
}
