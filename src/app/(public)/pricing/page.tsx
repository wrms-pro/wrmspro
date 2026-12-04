import type { Metadata } from 'next'
import Link from 'next/link'
import { absoluteUrl, DEFAULT_OG_IMAGE } from '@/lib/seo'
import { PricingPlans } from './pricing-plans'
import { Button } from '@/components/ui/button'
import { AuthLogo } from '@/components/auth-logo'
import { annualBillingAdvertised } from '@/lib/annual-billing'
import { SITE_CONTACT } from '@/lib/site-contact'

/**
 * Lived in layout.tsx while this page was a client component (a client
 * component cannot export metadata). The page is a server component now, so
 * the metadata sits with the page it describes.
 */
export const metadata: Metadata = {
  title: 'Pricing',
  description:
    'Plans and pricing for WRMS Pro workshop management software: work orders, invoicing, quotes, parts, scheduling and the customer portal.',
  alternates: { canonical: absoluteUrl('/pricing') },
  openGraph: {
    images: [DEFAULT_OG_IMAGE],
    type: 'website',
    url: absoluteUrl('/pricing'),
    title: 'Pricing | WRMS Pro',
    description:
      'Plans and pricing for WRMS Pro workshop management software: work orders, invoicing, quotes, parts, scheduling and the customer portal.',
  },
}

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-background selection:bg-brand/30 text-foreground overflow-hidden">
      {/* Navigation */}
      <nav className="fixed top-0 z-50 w-full glass-panel border-b border-border/40 transition-all">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 relative z-50"
            aria-label="WRMS Pro home"
          >
            <AuthLogo alt="WRMS Pro" />
          </Link>
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-muted-foreground">
            <Link href="/#features" className="hover:text-foreground transition-colors">
              Features
            </Link>
            <Link href="/#workflow" className="hover:text-foreground transition-colors">
              How it works
            </Link>
            <Link href="/use-cases" className="hover:text-foreground transition-colors">
              Use Cases
            </Link>
            <Link href="/#hosting" className="hover:text-foreground transition-colors">
              Hosting
            </Link>
            <Link href="/pricing" className="text-foreground font-semibold">
              Pricing
            </Link>
            <Link href="/blog" className="hover:text-foreground transition-colors">
              Blog
            </Link>
            <Link href="/docs" className="hover:text-foreground transition-colors">
              Docs
            </Link>
          </div>
          <div className="flex items-center gap-4">
            <Link
              href="/auth/sign-in"
              className="text-sm font-medium hover:text-brand-text transition-colors"
            >
              Sign In
            </Link>
            <Button
              asChild
              className="rounded-full shadow-lg shadow-brand/20 hover:shadow-brand/30 transition-all"
            >
              <Link href="/auth/sign-up">Get Started</Link>
            </Button>
          </div>
        </div>
      </nav>

      <main className="pt-32 pb-24 relative z-10">
        <div className="absolute top-0 inset-x-0 h-[500px] bg-gradient-to-b from-brand/10 to-transparent pointer-events-none" />

        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="text-center max-w-3xl mx-auto">
            <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight mb-6">
              Simple, transparent{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-brand to-chart-4">
                pricing
              </span>
            </h1>
            <p className="text-xl text-muted-foreground leading-relaxed">
              Choose the perfect plan for your workshop. No hidden fees, no surprises. Upgrade,
              downgrade, or cancel anytime.
            </p>
          </div>

          {/* The billing toggle and the plan grid: the page's only client code. */}
          <PricingPlans annualAvailable={annualBillingAdvertised()} />
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-border/40 py-12 bg-background relative z-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row justify-between items-center gap-4">
            <Link
              href="/"
              className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 relative z-50"
              aria-label="WRMS Pro home"
            >
              <AuthLogo alt="WRMS Pro" />
            </Link>
            <div className="flex gap-6 text-sm text-muted-foreground font-medium">
              <Link href="/terms" className="hover:text-brand-text transition-colors">
                Terms
              </Link>
              <Link href="/privacy" className="hover:text-brand-text transition-colors">
                Privacy
              </Link>
              <Link href="/contact" className="hover:text-brand-text transition-colors">
                Contact
              </Link>
              <Link href="/docs" className="hover:text-brand-text transition-colors">
                Docs
              </Link>
            </div>
            <span className="text-center text-sm text-muted-foreground md:text-right">
              © {new Date().getFullYear()} {SITE_CONTACT.companyName}. All rights reserved.
              <br />
              <span className="text-xs">
                {SITE_CONTACT.address.singleLine} ·{' '}
                <a
                  href={SITE_CONTACT.phoneHref}
                  className="hover:text-brand-text transition-colors"
                >
                  {SITE_CONTACT.phone}
                </a>{' '}
                ·{' '}
                <a
                  href={`mailto:${SITE_CONTACT.email}`}
                  className="hover:text-brand-text transition-colors"
                >
                  {SITE_CONTACT.email}
                </a>
              </span>
            </span>
          </div>
        </div>
      </footer>
    </div>
  )
}
