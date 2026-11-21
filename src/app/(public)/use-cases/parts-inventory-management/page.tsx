import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { USE_CASES } from '@/lib/use-cases-data'
import { absoluteUrl, SITE_NAME } from '@/lib/seo'
import { UseCasePageView } from '@/components/use-case-view'

const DATA = USE_CASES['parts-inventory-management']

export const metadata: Metadata = {
  title: `${DATA.title} | ${SITE_NAME}`,
  description: DATA.description,
  alternates: { canonical: absoluteUrl(`/use-cases/${DATA.slug}`) },
  openGraph: {
    images: [{ url: absoluteUrl(DATA.screenshots.primary.src), width: 1200, height: 630, alt: DATA.title }],
    type: 'website',
    url: absoluteUrl(`/use-cases/${DATA.slug}`),
    title: `${DATA.title} | ${SITE_NAME}`,
    description: DATA.description,
  },
}

export default function PartsInventoryManagementPage() {
  if (!DATA) notFound()
  return <UseCasePageView data={DATA} />
}
