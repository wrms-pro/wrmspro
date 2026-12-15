import { createRelativeLink } from 'fumadocs-ui/mdx'
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from 'fumadocs-ui/layouts/docs/page'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { AudienceBadges, PlanBadge, VerificationBadge } from '@/features/docs/Components/badges'
import { Feedback } from '@/features/docs/Components/feedback'
import { getMDXComponents } from '@/features/docs/Components/mdx-components'
import { sectionOf } from '@/features/docs/lib/sections'
import { absoluteUrl, siteName } from '@/features/docs/lib/site'
import { source } from '@/features/docs/lib/source'
import { DEFAULT_OG_IMAGE } from '@/lib/seo'

type Props = { params: Promise<{ slug?: string[] }> }

export default async function Page(props: Props) {
  const params = await props.params
  const page = source.getPage(params.slug)
  if (!page) notFound()

  const MDX = page.data.body
  const section = sectionOf(page.url)
  const jsonLd = buildJsonLd(page.url, page.data.title, page.data.description, section?.title)

  return (
    <DocsPage toc={page.data.toc} full={page.data.full}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription className="mb-0">{page.data.description}</DocsDescription>
      <div className="flex flex-wrap items-center gap-2 border-b border-fd-border pb-5 text-xs">
        {/* Verification is tracked in front matter for the docs team; readers
            only see it when a feature is not available yet. */}
        {page.data.verification === 'not-implemented' ? (
          <VerificationBadge status="not-implemented" />
        ) : null}
        {page.data.planFeature ? <PlanBadge feature={page.data.planFeature} /> : null}
        <AudienceBadges audience={page.data.audience} />
      </div>
      <DocsBody>
        <MDX components={getMDXComponents({ a: createRelativeLink(source, page) })} />
      </DocsBody>
      <Feedback pageUrl={page.url} />
    </DocsPage>
  )
}

function buildJsonLd(
  url: string,
  title: string,
  description: string | undefined,
  sectionTitle?: string
) {
  const crumbs = [
    { name: 'Documentation', item: absoluteUrl('/docs') },
    ...(sectionTitle && url !== '/docs'
      ? [{ name: sectionTitle, item: absoluteUrl(`/docs/${url.split('/')[2]}`) }]
      : []),
    { name: title, item: absoluteUrl(url) },
  ]
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'TechArticle',
        headline: title,
        description,
        url: absoluteUrl(url),
        inLanguage: 'en-AU',
        isPartOf: { '@type': 'WebSite', name: siteName, url: absoluteUrl('/docs') },
        about: {
          '@type': 'SoftwareApplication',
          name: 'WRMS Pro',
          applicationCategory: 'BusinessApplication',
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: crumbs
          .filter((c, i, all) => all.findIndex((x) => x.item === c.item) === i)
          .map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.item })),
      },
    ],
  }
}

export async function generateStaticParams() {
  return source.generateParams()
}

const DOCS_SEO_TITLE_OVERRIDES: Record<string, string> = {
  '/docs/administration/xero-integration':
    'Xero Integration for Workshop Software Australia | WRMS Pro',
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params
  const page = source.getPage(params.slug)
  if (!page) notFound()

  const url = absoluteUrl(page.url)
  const seoTitleOverride = DOCS_SEO_TITLE_OVERRIDES[page.url]
  const resolvedTitle = seoTitleOverride ?? page.data.title

  return {
    title: seoTitleOverride ? { absolute: seoTitleOverride } : page.data.title,
    description: page.data.description,
    keywords: page.data.keywords,
    alternates: { canonical: url },
    openGraph: {
      type: 'article',
      url,
      title: resolvedTitle,
      description: page.data.description,
      siteName,
      locale: 'en_AU',
      images: [DEFAULT_OG_IMAGE],
    },
    twitter: { card: 'summary', title: resolvedTitle, description: page.data.description },
  }
}
