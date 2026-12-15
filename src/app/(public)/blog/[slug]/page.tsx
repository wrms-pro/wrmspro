import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { AuthLogo } from '@/components/auth-logo'
import { getPost, getPosts } from '@/lib/blog'
import { sanitizeHtml } from '@/features/blog/Lib/sanitizeHtml'
import {
  convertInternalLinkPlaceholders,
  extractBlogFaqs,
} from '@/features/blog/Lib/blogSeoHelpers'
import {
  SITE_NAME,
  absoluteUrl,
  articleSchema,
  breadcrumbSchema,
  faqSchema,
  jsonLd,
  DEFAULT_OG_IMAGE,
} from '@/lib/seo'
import { SITE_CONTACT } from '@/lib/site-contact'

// Force server-side rendering at request time so the database is never
// queried during the Amplify build phase (no DB available at build time).
export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const post = await getPost(slug)
  if (!post) return { title: 'Article not found' }

  const url = absoluteUrl(`/blog/${post.slug}`)
  const ogImage = post.coverImage
    ? {
        url: absoluteUrl(post.coverImage),
        width: 1200,
        height: 630,
        alt: post.title,
      }
    : DEFAULT_OG_IMAGE

  return {
    title: post.title,
    description: post.description,
    alternates: { canonical: url },
    openGraph: {
      images: [ogImage],
      type: 'article',
      title: post.title,
      description: post.description,
      url,
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt ?? post.publishedAt,
      authors: [post.author],
    },
    twitter: {
      card: 'summary_large_image',
      title: post.title,
      description: post.description,
      images: [typeof ogImage === 'string' ? ogImage : ogImage.url],
    },
  }
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const post = await getPost(slug)
  if (!post) notFound()

  const allPosts = await getPosts()
  const postTagSet = new Set(post.tags.map((t) => t.toLowerCase()))
  const relatedPosts = allPosts
    .filter((p) => p.slug !== post.slug)
    .sort((a, b) => {
      const aScore =
        a.tags.filter((t) => postTagSet.has(t.toLowerCase())).length +
        (post.category && a.category === post.category ? 2 : 0)
      const bScore =
        b.tags.filter((t) => postTagSet.has(t.toLowerCase())).length +
        (post.category && b.category === post.category ? 2 : 0)
      if (bScore !== aScore) return bScore - aScore
      return b.publishedAt.localeCompare(a.publishedAt)
    })
    .slice(0, 3)

  const normalizedContent = convertInternalLinkPlaceholders(post.content)
  const faqs = extractBlogFaqs(normalizedContent)

  return (
    <div className="min-h-screen bg-background text-foreground">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(articleSchema(post)) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd(
            breadcrumbSchema([
              { name: 'Home', path: '/' },
              { name: 'Blog', path: '/blog' },
              { name: post.title, path: `/blog/${post.slug}` },
            ])
          ),
        }}
      />
      {faqs.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd(faqSchema(faqs)) }}
        />
      )}

      <header className="border-b border-border">
        <nav className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            aria-label={`${SITE_NAME} home`}
            className="flex items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
          >
            <AuthLogo alt={SITE_NAME} />
          </Link>
          <Link
            href="/blog"
            className="rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
          >
            All articles
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-14 sm:px-6 sm:py-20">
        <article>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            {post.category && (
              <span className="rounded-full border border-brand/25 bg-brand/10 px-2.5 py-0.5 text-xs font-medium text-brand-text">
                {post.category}
              </span>
            )}
            <span>By {post.author}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
            <span aria-hidden="true">·</span>
            <span>{post.readingMinutes} min read</span>
            {post.updatedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>Updated {formatDate(post.updatedAt)}</span>
              </>
            )}
          </div>

          <h1 className="mt-4 text-balance text-3xl font-extrabold tracking-tight sm:text-5xl">
            {post.title}
          </h1>
          <p className="mt-5 text-pretty text-lg leading-relaxed text-muted-foreground">
            {post.description}
          </p>

          {post.coverImage && (
            <div className="relative mt-8 overflow-hidden rounded-2xl border border-border">
              <Image
                src={post.coverImage}
                alt={post.title}
                width={1200}
                height={630}
                sizes="(max-width: 768px) 100vw, 768px"
                priority
                fetchPriority="high"
                unoptimized={
                  post.coverImage.endsWith('.svg') ||
                  (!post.coverImage.startsWith('/') && !post.coverImage.includes('unsplash.com'))
                }
                className="w-full max-h-[26rem] object-cover"
              />
            </div>
          )}

          {/*
            Typography is set here rather than with a prose plugin, which is
            not installed. Headings step down from the h1 above so the document
            outline stays in order -- a jumbled outline is one of the few
            content-structure problems a crawler will actually notice.
          */}
          <div
            className="mt-12 space-y-6 leading-relaxed
              [&_a]:text-brand-text [&_a]:underline [&_a]:underline-offset-4
              [&_blockquote]:border-l-2 [&_blockquote]:border-brand [&_blockquote]:pl-4 [&_blockquote]:text-muted-foreground
              [&_code]:rounded [&_code]:bg-secondary [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-sm
              [&_figcaption]:mt-2 [&_figcaption]:text-center [&_figcaption]:text-xs [&_figcaption]:text-muted-foreground
              [&_figure]:my-8
              [&_h2]:mt-12 [&_h2]:text-balance [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:tracking-tight
              [&_h3]:mt-8 [&_h3]:text-xl [&_h3]:font-semibold
              [&_img]:w-full [&_img]:rounded-xl [&_img]:border [&_img]:border-border [&_img]:object-cover
              [&_li]:leading-relaxed
              [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-6
              [&_p]:text-pretty
              [&_table]:w-full [&_table]:text-left [&_td]:border-t [&_td]:border-border [&_td]:py-2
              [&_th]:border-b [&_th]:border-border [&_th]:py-2 [&_th]:font-semibold
              [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6"
          >
            {normalizedContent.trim().startsWith('<') ? (
              <div
                className="space-y-4"
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(normalizedContent) }}
              />
            ) : (
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{normalizedContent}</ReactMarkdown>
            )}
          </div>
        </article>

        {relatedPosts.length > 0 && (
          <section
            className="mt-16 border-t border-border pt-12"
            aria-labelledby="related-posts-heading"
          >
            <h2 id="related-posts-heading" className="text-xl font-bold tracking-tight">
              More WRMS Pro Workshop Guides
            </h2>
            <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-3">
              {relatedPosts.map((related) => {
                const relCover = related.coverImage || '/images/blog/dvi-inspections.svg'
                const relUnopt =
                  relCover.endsWith('.svg') ||
                  (!relCover.startsWith('/') && !relCover.includes('unsplash.com'))
                return (
                  <Link
                    key={related.slug}
                    href={`/blog/${related.slug}`}
                    className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-brand/40"
                  >
                    <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-border bg-muted/40">
                      <Image
                        src={relCover}
                        alt={related.title}
                        width={400}
                        height={225}
                        sizes="(max-width: 640px) 100vw, 240px"
                        unoptimized={relUnopt}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="flex flex-1 flex-col p-4">
                      <time
                        dateTime={related.publishedAt}
                        className="text-xs text-muted-foreground"
                      >
                        {formatDate(related.publishedAt)}
                      </time>
                      <h3 className="mt-1.5 line-clamp-2 text-sm font-semibold group-hover:text-brand-text">
                        {related.title}
                      </h3>
                    </div>
                  </Link>
                )
              })}
            </div>
          </section>
        )}

        <aside className="mt-16 rounded-2xl border border-border bg-card p-8">
          <h2 className="text-lg font-semibold">Run your workshop on WRMS Pro</h2>
          <p className="mt-2 text-pretty leading-relaxed text-muted-foreground">
            Work orders, invoicing, parts and scheduling in one place. Built specifically for
            Australian automotive repairers with GST compliance and Australian Consumer Law
            standards.
          </p>
          <div className="mt-4 flex flex-wrap gap-2 text-sm">
            <Link
              href="/use-cases/auto-repair-workshops"
              className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-brand/40 hover:text-foreground"
            >
              Auto Repair Workshops
            </Link>
            <Link
              href="/use-cases/servicing-inspections"
              className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-brand/40 hover:text-foreground"
            >
              Digital Vehicle Inspections
            </Link>
            <Link
              href="/use-cases/billing-invoicing"
              className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-brand/40 hover:text-foreground"
            >
              GST Invoicing & Billing
            </Link>
            <Link
              href="/pricing"
              className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-brand/40 hover:text-foreground"
            >
              Plans & Pricing
            </Link>
          </div>
          <Link
            href="/auth/sign-up"
            className="mt-6 inline-flex h-11 items-center rounded-md bg-brand px-6 font-medium text-brand-foreground transition-colors hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            Create an account
          </Link>
        </aside>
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
