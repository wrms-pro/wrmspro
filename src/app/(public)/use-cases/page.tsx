import type { Metadata } from 'next'
import Link from 'next/link'
import Image from 'next/image'
import { Button } from '@/components/ui/button'
import { AuthLogo } from '@/components/auth-logo'
import { AuthButtons } from '@/app/(public)/auth-buttons'
import { ALL_USE_CASES } from '@/lib/use-cases-data'
import {
  SITE_NAME,
  absoluteUrl,
  breadcrumbSchema,
  faqSchema,
  jsonLd,
  DEFAULT_OG_IMAGE,
} from '@/lib/seo'
import {
  ArrowRight,
  Wrench,
  CheckCircle2,
  Menu,
  ChevronRight,
  ShieldCheck,
  Server,
  Zap,
  Users,
} from 'lucide-react'
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet'
import { SITE_CONTACT } from '@/lib/site-contact'

const TITLE = 'Workshop Management Use Cases & Industry Solutions'
const DESCRIPTION =
  'Discover how WRMS Pro powers independent mechanics, multi-bay workshops, tyre specialists, commercial fleets, parts managers, and large service centres across Australia.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: absoluteUrl('/use-cases') },
  openGraph: {
    images: [DEFAULT_OG_IMAGE],
    type: 'website',
    url: absoluteUrl('/use-cases'),
    title: TITLE,
    description: DESCRIPTION,
  },
}

const USE_CASES_FAQS = [
  {
    q: 'Can WRMS Pro adapt to both solo mechanics and multi-bay service centres?',
    a: 'Yes. WRMS Pro scales from solo owner-operators using tablets in mobile vans to multi-bay workshops with 25+ staff, multiple service writers, and multiple workshop locations.',
  },
  {
    q: 'Is WRMS Pro compliant with Australian tax and invoicing standards?',
    a: 'Yes. All invoices, quotes, and customer statements are pre-configured for Australian 10% GST compliance and display your registered ABN, contact information, and bank deposit details.',
  },
  {
    q: 'Can we import our existing customer and vehicle database?',
    a: 'Yes. WRMS Pro provides CSV import capabilities for customers, vehicles, and parts catalogues, allowing you to transition from paper records or legacy software in hours.',
  },
  {
    q: 'Does WRMS Pro lock us into a long-term contract?',
    a: 'No. All plans operate on month-to-month billing with no lock-in contracts. You can upgrade, downgrade, or cancel your subscription at any time.',
  },
]

const FOCUS_LINK =
  'rounded-md transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand'

export default function UseCasesIndexPage() {
  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-brand/25">
      {/* ── Structured Data ────────────────────────────────────────── */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd(
            breadcrumbSchema([
              { name: 'Home', path: '/' },
              { name: 'Use Cases', path: '/use-cases' },
            ])
          ),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd(faqSchema(USE_CASES_FAQS)),
        }}
      />

      {/* ── Announcement bar ────────────────────────────────────────── */}
      <div className="relative z-50 border-b border-brand/20 bg-brand/8 py-2 text-center text-xs font-medium text-brand-text sm:text-sm">
        <span className="inline-flex items-center gap-2">
          <span
            className="size-1.5 rounded-full bg-brand motion-safe:animate-pulse"
            aria-hidden="true"
          />
          14-day free trial · Full access · Cancel anytime
          <Link
            href="/auth/sign-up"
            className="ml-1 underline underline-offset-2 hover:no-underline"
          >
            Start now →
          </Link>
        </span>
      </div>

      {/* ── Navigation ──────────────────────────────────────────────── */}
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-xl">
        <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            aria-label="WRMS Pro home"
            className="flex items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
          >
            <AuthLogo alt="WRMS Pro" />
          </Link>

          <div className="hidden items-center gap-8 text-sm font-medium text-muted-foreground md:flex">
            <Link href="/#features" className={FOCUS_LINK}>
              Features
            </Link>
            <Link href="/#workflow" className={FOCUS_LINK}>
              How it works
            </Link>
            <Link href="/use-cases" className="text-foreground font-semibold">
              Use Cases
            </Link>
            <Link href="/#hosting" className={FOCUS_LINK}>
              Hosting
            </Link>
            <Link href="/pricing" className={FOCUS_LINK}>
              Pricing
            </Link>
            <Link href="/blog" className={FOCUS_LINK}>
              Blog
            </Link>
            <Link href="/docs" className={FOCUS_LINK}>
              Docs
            </Link>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <AuthButtons />
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="md:hidden">
                  <Menu className="size-5" />
                  <span className="sr-only">Toggle menu</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[80vw] sm:w-[350px] p-6">
                <div className="flex flex-col gap-6 mt-6">
                  <Link href="/#features" className="text-lg font-medium">
                    Features
                  </Link>
                  <Link href="/#workflow" className="text-lg font-medium">
                    How it works
                  </Link>
                  <Link href="/use-cases" className="text-lg font-medium text-brand-text">
                    Use Cases
                  </Link>
                  <Link href="/#hosting" className="text-lg font-medium">
                    Hosting
                  </Link>
                  <Link href="/pricing" className="text-lg font-medium">
                    Pricing
                  </Link>
                  <Link href="/blog" className="text-lg font-medium">
                    Blog
                  </Link>
                  <Link href="/docs" className="text-lg font-medium">
                    Docs
                  </Link>
                  <div className="h-px bg-border my-2" />
                  <Link href="/auth/sign-in" className="text-lg font-medium text-muted-foreground">
                    Sign in
                  </Link>
                  <Button
                    asChild
                    className="w-full justify-center bg-brand text-brand-foreground rounded-full"
                  >
                    <Link href="/auth/sign-up">Start free trial</Link>
                  </Button>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </nav>
      </header>

      {/* ── Breadcrumb Bar ─────────────────────────────────────────── */}
      <div className="border-b border-border/40 bg-card/30">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-3 text-xs text-muted-foreground sm:px-6 lg:px-8">
          <Link href="/" className="hover:text-foreground transition-colors">
            Home
          </Link>
          <ChevronRight className="size-3.5" />
          <span className="font-medium text-foreground">Use Cases</span>
        </div>
      </div>

      {/* ── Hero Section ────────────────────────────────────────────── */}
      <section className="relative overflow-hidden pt-16 pb-20 lg:pt-20 lg:pb-28">
        <div className="absolute top-0 right-1/3 -z-10 h-[500px] w-[500px] rounded-full bg-brand/10 blur-[120px] pointer-events-none" />
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-brand/30 bg-brand/10 px-4 py-1.5 text-xs font-semibold text-brand-text mb-6">
            <Wrench className="size-3.5" />
            <span>Tailored Workshop Solutions</span>
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-6xl text-balance max-w-4xl mx-auto">
            Built for how your workshop{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-brand to-chart-4">
              actually runs
            </span>
          </h1>
          <p className="mt-6 text-lg sm:text-xl text-muted-foreground max-w-3xl mx-auto leading-relaxed text-pretty">
            Whether you operate a mobile service van, manage a high-turnover multi-bay garage, or
            direct a multi-location repair group, WRMS Pro adapts to your exact operational
            workflow.
          </p>

          <div className="mt-10 flex flex-wrap justify-center gap-4">
            <Button
              asChild
              size="lg"
              className="rounded-full bg-brand text-brand-foreground shadow-lg shadow-brand/20 hover:shadow-brand/30"
            >
              <Link href="/auth/sign-up">
                Start 14-Day Free Trial
                <ArrowRight className="ml-2 size-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="rounded-full">
              <Link href="/pricing">View All Plans</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* ── 10 Use Cases Grid ───────────────────────────────────────── */}
      <section className="border-t border-border/60 bg-card/20 py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
              10 Dedicated Workshop Use Cases
            </h2>
            <p className="mt-4 text-base text-muted-foreground sm:text-lg">
              Explore in-depth workflows, real screenshots, and verified capabilities tailored to
              your trade.
            </p>
          </div>

          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-2">
            {ALL_USE_CASES.map((uc) => (
              <div
                key={uc.slug}
                className="group relative overflow-hidden rounded-2xl border border-border/80 bg-card/60 transition-all hover:border-brand/50 hover:bg-card/90 flex flex-col justify-between shadow-sm"
              >
                <div>
                  {/* Screenshot Preview */}
                  <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-border/60 bg-muted/20">
                    <Image
                      src={uc.screenshots.primary.src}
                      alt={uc.screenshots.primary.alt}
                      width={640}
                      height={360}
                      sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 380px"
                      className="object-cover w-full h-full transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute top-3 left-3 rounded-full border border-brand/30 bg-background/90 px-3 py-1 text-xs font-semibold text-brand-text backdrop-blur-md">
                      {uc.badge}
                    </div>
                  </div>

                  {/* Body Content */}
                  <div className="p-6">
                    <h3 className="text-xl font-bold text-foreground group-hover:text-brand-text transition-colors">
                      {uc.shortTitle}
                    </h3>
                    <p className="mt-3 text-sm text-muted-foreground leading-relaxed">
                      {uc.description}
                    </p>

                    {/* Key features bullets */}
                    <div className="mt-4 space-y-2">
                      {uc.verifiedFeatures.slice(0, 2).map((f, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-2 text-xs text-muted-foreground"
                        >
                          <CheckCircle2 className="size-3.5 text-emerald-400 mt-0.5 shrink-0" />
                          <span>
                            <strong className="text-foreground">{f.name}:</strong> {f.detail}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Footer Link */}
                <div className="border-t border-border/60 p-6 pt-4 bg-muted/20">
                  <Link
                    href={`/use-cases/${uc.slug}`}
                    className="inline-flex items-center text-sm font-semibold text-brand-text group-hover:translate-x-1 transition-transform"
                  >
                    Explore {uc.shortTitle} details
                    <ArrowRight className="ml-1.5 size-4" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Built for Australian Workshops ──────────────────────────── */}
      <section className="py-16 lg:py-24 border-t border-border/60">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Engineered for Australian Automotive Standards
            </h2>
            <p className="mt-4 text-base text-muted-foreground sm:text-lg">
              WRMS Pro satisfies the rigorous compliance, performance, and operational expectations
              of Australian mechanics.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-border/60 bg-card/40 p-6">
              <ShieldCheck className="size-8 text-brand-text mb-4" />
              <h3 className="font-bold text-foreground text-base mb-2">100% ATO & GST Ready</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Pre-configured 10% GST calculations, ABN validation, and compliant tax invoice
                generation for seamless BAS reporting.
              </p>
            </div>

            <div className="rounded-2xl border border-border/60 bg-card/40 p-6">
              <Server className="size-8 text-brand-text mb-4" />
              <h3 className="font-bold text-foreground text-base mb-2">AWS Sydney Hosting</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                All data, backups, and media are hosted in AWS ap-southeast-2 (Sydney) for
                lightning-fast latency and strict Australian data sovereignty.
              </p>
            </div>

            <div className="rounded-2xl border border-border/60 bg-card/40 p-6">
              <Zap className="size-8 text-brand-text mb-4" />
              <h3 className="font-bold text-foreground text-base mb-2">
                Mobile Progressive Web App
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Runs on any tablet or mobile device directly from your browser. No app store
                installation or forced updates required.
              </p>
            </div>

            <div className="rounded-2xl border border-border/60 bg-card/40 p-6">
              <Users className="size-8 text-brand-text mb-4" />
              <h3 className="font-bold text-foreground text-base mb-2">
                Transparent Local Pricing
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Clear AUD pricing from $85/month. No surprise fees, no credit card needed for 14-day
                trials, and no lock-in contracts.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── FAQs Section ────────────────────────────────────────────── */}
      <section className="border-t border-border/60 bg-card/20 py-16 lg:py-24">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-2xl font-bold tracking-tight sm:text-4xl">
              Frequently Asked Questions
            </h2>
            <p className="mt-3 text-muted-foreground">
              Have questions about how WRMS Pro fits into your workshop?
            </p>
          </div>

          <div className="space-y-6">
            {USE_CASES_FAQS.map((faq, i) => (
              <div key={i} className="rounded-xl border border-border/60 bg-card/60 p-6">
                <h3 className="font-bold text-foreground text-base mb-2">{faq.q}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Final Call to Action ────────────────────────────────────── */}
      <section className="border-t border-border/60 bg-gradient-to-b from-card/30 to-background py-16 text-center">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Ready to streamline your workshop operations?
          </h2>
          <p className="mt-4 text-base text-muted-foreground sm:text-lg">
            Join automotive workshops across Australia. Start your 14-day full-access trial today.
          </p>
          <div className="mt-8 flex justify-center gap-4">
            <Button
              asChild
              size="lg"
              className="rounded-full bg-brand text-brand-foreground shadow-lg shadow-brand/20"
            >
              <Link href="/auth/sign-up">Start 14-Day Free Trial</Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="rounded-full">
              <Link href="/pricing">Compare Plans</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* ── Footer ─────────────────────────────────────────────────── */}
      <footer className="border-t border-border/40 py-12 bg-background">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row justify-between items-center gap-4">
            <Link href="/" className="flex items-center gap-2" aria-label="WRMS Pro home">
              <AuthLogo alt="WRMS Pro" />
            </Link>
            <div className="flex flex-wrap gap-6 text-sm text-muted-foreground font-medium justify-center">
              <Link href="/use-cases" className="hover:text-brand-text transition-colors">
                Use Cases
              </Link>
              <Link href="/pricing" className="hover:text-brand-text transition-colors">
                Pricing
              </Link>
              <Link href="/blog" className="hover:text-brand-text transition-colors">
                Blog
              </Link>
              <Link href="/docs" className="hover:text-brand-text transition-colors">
                Docs
              </Link>
              <Link href="/terms" className="hover:text-brand-text transition-colors">
                Terms
              </Link>
              <Link href="/privacy" className="hover:text-brand-text transition-colors">
                Privacy
              </Link>
              <Link href="/contact" className="hover:text-brand-text transition-colors">
                Contact
              </Link>
            </div>
            <span className="text-center text-sm text-muted-foreground md:text-right">
              © {new Date().getFullYear()} {SITE_NAME}. All rights reserved.
              <br />
              <span className="text-xs text-muted-foreground/80">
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
