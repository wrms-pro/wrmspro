import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { USE_CASES } from '@/lib/use-cases-data'
import { absoluteUrl } from '@/lib/seo'
import { UseCasePageView } from '@/components/use-case-view'

const DATA = USE_CASES['independent-mechanics']

const SEO_TITLE = 'Workshop Software for Independent Mechanics Australia | WRMS Pro'

export const metadata: Metadata = {
  title: {
    absolute: SEO_TITLE,
  },
  description: DATA.description,
  alternates: { canonical: absoluteUrl(`/use-cases/${DATA.slug}`) },
  openGraph: {
    images: [
      { url: absoluteUrl(DATA.screenshots.primary.src), width: 1200, height: 630, alt: SEO_TITLE },
    ],
    type: 'website',
    locale: 'en_AU',
    url: absoluteUrl(`/use-cases/${DATA.slug}`),
    title: SEO_TITLE,
    description: DATA.description,
  },
}

export default function IndependentMechanicsPage() {
  if (!DATA) notFound()
  return <UseCasePageView data={DATA} />
}
