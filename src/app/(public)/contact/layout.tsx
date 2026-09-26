import type { Metadata } from 'next'
import { absoluteUrl, DEFAULT_OG_IMAGE } from '@/lib/seo'

/** See pricing/layout.tsx: the page is a client component, so metadata cannot live in it. */
export const metadata: Metadata = {
  title: 'Contact',
  description:
    'Get in touch with the WRMS Pro team about workshop management software, pricing, or a self-hosted deployment.',
  alternates: { canonical: absoluteUrl('/contact') },
  openGraph: {
    images: [DEFAULT_OG_IMAGE],
    type: 'website',
    url: absoluteUrl('/contact'),
    title: 'Contact | WRMS Pro',
    description:
      'Get in touch with the WRMS Pro team about workshop management software, pricing, or a self-hosted deployment.',
  },
}

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return children
}
