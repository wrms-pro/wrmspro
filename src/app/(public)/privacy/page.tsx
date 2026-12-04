import type { Metadata } from 'next'
import Link from 'next/link'
import { AuthLogo } from '@/components/auth-logo'
import { Button } from '@/components/ui/button'
import { absoluteUrl, DEFAULT_OG_IMAGE } from '@/lib/seo'
import { SITE_CONTACT } from '@/lib/site-contact'

export const metadata: Metadata = {
  // See terms/page.tsx: the root title template supplies the suffix.
  title: 'Privacy Policy',
  description:
    'How WRMS Pro collects, stores and protects workshop and customer data, and what rights you have over it.',
  alternates: { canonical: absoluteUrl('/privacy') },
  openGraph: {
    images: [DEFAULT_OG_IMAGE],
    type: 'website',
    url: absoluteUrl('/privacy'),
    title: 'Privacy Policy | WRMS Pro',
  },
}

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-background selection:bg-brand/30 text-foreground">
      {/* Navigation */}
      <nav className="fixed top-0 z-50 w-full glass-panel border-b border-border/40 transition-all">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            aria-label="WRMS Pro home"
            className="flex items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
          >
            <AuthLogo alt="WRMS Pro" />
          </Link>
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-muted-foreground">
            <Link href="/#features" className="hover:text-foreground transition-colors">
              Features
            </Link>
            <Link href="/pricing" className="hover:text-foreground transition-colors">
              Pricing
            </Link>
            <Link href="/contact" className="hover:text-foreground transition-colors">
              Contact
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

      <main className="mx-auto max-w-4xl p-4 sm:p-8 pt-32 pb-24">
        <div className="rounded-3xl border bg-background/50 p-8 sm:p-12 shadow-xl shadow-background/5 glass">
          {/* Header */}
          <div className="border-b border-border/50 pb-8 mb-8 text-center">
            <div className="flex justify-center mb-6">
              <AuthLogo alt="WRMS Pro" />
            </div>
            <h1 className="text-4xl font-extrabold tracking-tight">Privacy Policy</h1>
            <p className="mt-4 text-muted-foreground">Last updated: March 2026</p>
          </div>

          {/* Content */}
          <div className="prose prose-slate dark:prose-invert max-w-none prose-headings:font-bold prose-headings:tracking-tight prose-a:text-brand-text hover:prose-a:text-brand-text/80 prose-p:leading-relaxed prose-li:leading-relaxed">
            <h2>1. Introduction</h2>
            <p>
              Welcome to WRMS Pro ("we," "our," or "us"). We respect your privacy and are committed
              to protecting your personal data. This Privacy Policy explains how we collect, use,
              disclose, and safeguard your information when you visit our website or use our
              workshop management platform (collectively, the "Services").
            </p>
            <p>
              Please read this Privacy Policy carefully. If you do not agree with the terms of this
              privacy policy, please do not access the site or use our Services.
            </p>

            <h2>2. Data We Collect</h2>
            <p>
              We may collect information about you in a variety of ways. The information we may
              collect via the Services includes:
            </p>
            <h3>Personal Data</h3>
            <p>
              Personally identifiable information, such as your name, shipping address, email
              address, and telephone number, and demographic information that you voluntarily give
              to us when you register with the Services or when you choose to participate in various
              activities related to the Services.
            </p>
            <h3>Derivative Data</h3>
            <p>
              Information our servers automatically collect when you access the Services, such as
              your IP address, your browser type, your operating system, your access times, and the
              pages you have viewed directly before and after accessing the Services.
            </p>

            <h2>3. Use of Your Information</h2>
            <p>
              Having accurate information about you permits us to provide you with a smooth,
              efficient, and customized experience. Specifically, we may use information collected
              about you via the Services to:
            </p>
            <ul>
              <li>Create and manage your account.</li>
              <li>
                Process your transactions and send you related information, including confirmations
                and invoices.
              </li>
              <li>
                Manage your workshop operations, including work orders, inventory, and customer
                databases as directed by you.
              </li>
              <li>
                Send you administrative information, such as product announcements, security alerts,
                and support messages.
              </li>
              <li>Respond to customer service requests and provide support.</li>
              <li>
                Monitor and analyze usage and trends to improve your experience with the Services.
              </li>
            </ul>

            <h2>4. Security of Your Information</h2>
            <p>
              We use administrative, technical, and physical security measures to help protect your
              personal information. While we have taken reasonable steps to secure the personal
              information you provide to us, please be aware that despite our efforts, no security
              measures are perfect or impenetrable, and no method of data transmission can be
              guaranteed against any interception or other type of misuse.
            </p>

            <h2>5. Contact Us</h2>
            <p>
              If you have questions or comments about this Privacy Policy, please contact us at:
            </p>
            <p>
              <strong>WRMS Pro Support</strong>
              <br />
              Email: <a href={`mailto:${SITE_CONTACT.email}`}>{SITE_CONTACT.email}</a>
              <br />
              Phone: <a href={SITE_CONTACT.phoneHref}>{SITE_CONTACT.phone}</a>
              <br />
              Support Hours: {SITE_CONTACT.hours.days}, {SITE_CONTACT.hours.start} –{' '}
              {SITE_CONTACT.hours.end} {SITE_CONTACT.timezoneLabel}
              <br />
              Address: {SITE_CONTACT.address.singleLine}
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-border/40 py-12 bg-background relative z-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row justify-between items-center gap-4">
            <Link
              href="/"
              aria-label="WRMS Pro home"
              className="flex items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
            >
              <AuthLogo alt="WRMS Pro" />
            </Link>
            <div className="flex gap-6 text-sm text-muted-foreground font-medium">
              <Link href="/terms" className="hover:text-brand-text transition-colors">
                Terms
              </Link>
              <Link
                href="/privacy"
                className="hover:text-foreground font-semibold transition-colors"
              >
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
