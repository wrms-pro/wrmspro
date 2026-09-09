import type { Metadata } from 'next'
import { absoluteUrl } from '@/lib/seo'

/**
 * The metadata lives here rather than in page.tsx because that page is a
 * client component, and a client component cannot export `metadata` -- Next
 * only reads it from the server. A layout is the smallest server boundary
 * that can carry it without rewriting the page.
 */
export const metadata: Metadata = {
  title: 'Pricing',
  description:
    'Plans and pricing for WRMS Pro workshop management software: work orders, invoicing, quotes, parts, scheduling and the customer portal.',
  alternates: { canonical: absoluteUrl('/pricing') },
  openGraph: {
    type: 'website',
    url: absoluteUrl('/pricing'),
    title: 'Pricing | WRMS Pro',
    description:
      'Plans and pricing for WRMS Pro workshop management software: work orders, invoicing, quotes, parts, scheduling and the customer portal.',
  },
}

export default function PricingLayout({ children }: { children: React.ReactNode }) {
  return children
}
