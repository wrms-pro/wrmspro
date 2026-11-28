import { DocsLayout } from 'fumadocs-ui/layouts/docs'
import { RootProvider } from 'fumadocs-ui/provider/next'
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { baseOptions } from '@/features/docs/lib/layout.shared'
import { siteName } from '@/features/docs/lib/site'
import { source } from '@/features/docs/lib/source'
import './docs.css'

export const metadata: Metadata = {
  title: { default: siteName, template: `%s | ${siteName}` },
  description:
    'How to run your workshop in WRMS Pro: customers, vehicles, work orders, inspections, quotes, invoices, payments, inventory and customer messaging.',
}

/**
 * The public documentation. It lives inside the product app so there is one
 * deployment and one source of content (content/docs), linked from the site
 * footer, from Settings → About and from the in-app "Read more" links.
 */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <RootProvider
      theme={{ enabled: false }}
      search={{ options: { api: '/api/public/docs-search' } }}
    >
      <DocsLayout tree={source.getPageTree()} {...baseOptions()}>
        {children}
      </DocsLayout>
    </RootProvider>
  )
}
