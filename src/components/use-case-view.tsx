import Link from 'next/link'
import Image from 'next/image'
import { Button } from '@/components/ui/button'
import { AuthLogo } from '@/components/auth-logo'
import { AuthButtons } from '@/app/(public)/auth-buttons'
import { UseCaseData, ALL_USE_CASES } from '@/lib/use-cases-data'
import { SITE_NAME, breadcrumbSchema, faqSchema, jsonLd, useCaseArticleSchema } from '@/lib/seo'
import { ArrowRight, CheckCircle2, AlertCircle, Sparkles, ChevronRight, Menu } from 'lucide-react'
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet'
import { SITE_CONTACT } from '@/lib/site-contact'

const FOCUS_LINK =
  'rounded-md transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand'

export function UseCasePageView({ data }: { data: UseCaseData }) {
  const otherUseCases = ALL_USE_CASES.filter((u) => u.slug !== data.slug).slice(0, 3)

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
              { name: data.shortTitle, path: `/use-cases/${data.slug}` },
            ])
          ),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd(
            useCaseArticleSchema({
              title: data.title,
              description: data.description,
              slug: data.slug,
              image: data.screenshots.primary.src,
            })
          ),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd(faqSchema(data.faqs)),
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
          <Link href="/use-cases" className="hover:text-foreground transition-colors">
            Use Cases
          </Link>
          <ChevronRight className="size-3.5" />
          <span className="font-medium text-foreground">{data.shortTitle}</span>
        </div>
      </div>

      {/* ── Hero Section ────────────────────────────────────────────── */}
      <section className="relative overflow-hidden pt-12 pb-16 lg:pt-16 lg:pb-24">
        <div className="absolute top-0 right-1/4 -z-10 h-96 w-96 rounded-full bg-brand/10 blur-3xl pointer-events-none" />
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-brand/30 bg-brand/10 px-3.5 py-1 text-xs font-semibold text-brand-text">
              <Sparkles className="size-3.5" />
              <span>{data.badge}</span>
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl text-balance">
              {data.title}
            </h1>
            <p className="mt-6 text-lg sm:text-xl text-muted-foreground leading-relaxed text-pretty">
              {data.heroIntro}
            </p>
            <div className="mt-4 rounded-xl border border-border/60 bg-card/50 p-4 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">Target Audience: </span>
              {data.targetAudience}
            </div>

            <div className="mt-8 flex flex-wrap gap-4">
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
                <Link href="/pricing">View Plans & Pricing</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* ── Primary Screenshot ───────────────────────────────────────── */}
      <section className="border-y border-border/60 bg-card/20 py-12 lg:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-2xl">
            <div className="border-b border-border/60 bg-muted/40 px-4 py-3 flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium text-foreground">
                {data.screenshots.primary.caption}
              </span>
              <span className="hidden sm:inline">WRMS Pro Workshop Interface</span>
            </div>
            <div className="relative aspect-[16/9] w-full bg-muted/20">
              <Image
                src={data.screenshots.primary.src}
                alt={data.screenshots.primary.alt}
                width={data.screenshots.primary.width}
                height={data.screenshots.primary.height}
                sizes="(max-width: 768px) 100vw, (max-width: 1280px) 92vw, 1200px"
                className="object-cover w-full h-full"
                priority
                fetchPriority="high"
              />
            </div>
          </div>
        </div>
      </section>

      {/* ── Challenges & Solutions ──────────────────────────────────── */}
      <section className="py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-2xl font-bold tracking-tight sm:text-4xl">
              Common Challenges & WRMS Pro Solutions
            </h2>
            <p className="mt-4 text-base text-muted-foreground sm:text-lg">
              Built specifically to eliminate friction, lost billable time, and manual paperwork.
            </p>
          </div>

          <div className="grid gap-8 lg:grid-cols-2">
            {/* The Challenges */}
            <div className="space-y-6">
              <h3 className="text-lg font-bold tracking-tight flex items-center gap-2 text-destructive">
                <AlertCircle className="size-5" />
                Key Industry Friction Points
              </h3>
              <div className="space-y-4">
                {data.challenges.map((c, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-destructive/20 bg-destructive/5 p-5"
                  >
                    <p className="font-semibold text-foreground">{c.problem}</p>
                    <p className="mt-2 text-sm text-muted-foreground">{c.impact}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* The Solutions */}
            <div className="space-y-6">
              <h3 className="text-lg font-bold tracking-tight flex items-center gap-2 text-emerald-400">
                <CheckCircle2 className="size-5" />
                How WRMS Pro Solves It
              </h3>
              <div className="space-y-4">
                {data.solutions.map((s, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-5"
                  >
                    <p className="font-semibold text-foreground">{s.title}</p>
                    <p className="mt-2 text-sm text-muted-foreground">{s.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Verified Features Grid ──────────────────────────────────── */}
      <section className="border-t border-border/60 bg-card/20 py-16 lg:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Verified Platform Capabilities
            </h2>
            <p className="mt-3 text-muted-foreground">
              Features tested and confirmed in active workshop operations.
            </p>
          </div>

          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {data.verifiedFeatures.map((feat, i) => (
              <div key={i} className="rounded-xl border border-border/60 bg-card/60 p-5 shadow-sm">
                <div className="flex items-center gap-2 text-brand-text mb-3">
                  <CheckCircle2 className="size-4 shrink-0" />
                  <span className="font-semibold text-foreground text-sm">{feat.name}</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">{feat.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Step-by-Step Workflow ───────────────────────────────────── */}
      <section className="py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-2xl font-bold tracking-tight sm:text-4xl">
              Standard Operating Workflow
            </h2>
            <p className="mt-4 text-base text-muted-foreground sm:text-lg">
              From arrival to invoice payment in four seamless steps.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {data.workflowSteps.map((step, i) => (
              <div
                key={i}
                className="relative rounded-2xl border border-border/60 bg-card/40 p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="text-3xl font-extrabold text-brand-text mb-4 font-mono">
                    {step.step}
                  </div>
                  <h3 className="font-bold text-foreground text-base mb-2">{step.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {step.description}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Secondary Screenshot if available */}
          {data.screenshots.secondary && (
            <div className="mt-16 overflow-hidden rounded-2xl border border-border/80 bg-card shadow-xl">
              <div className="border-b border-border/60 bg-muted/40 px-4 py-3 flex items-center justify-between text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  {data.screenshots.secondary.caption}
                </span>
              </div>
              <div className="relative aspect-[16/9] w-full bg-muted/20">
                <Image
                  src={data.screenshots.secondary.src}
                  alt={data.screenshots.secondary.alt}
                  width={data.screenshots.secondary.width}
                  height={data.screenshots.secondary.height}
                  sizes="(max-width: 768px) 100vw, (max-width: 1280px) 92vw, 1200px"
                  loading="lazy"
                  className="object-cover w-full h-full"
                />
              </div>
            </div>
          )}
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
              Clear answers regarding {data.shortTitle.toLowerCase()} workflow and setup.
            </p>
          </div>

          <div className="space-y-6">
            {data.faqs.map((faq, i) => (
              <div key={i} className="rounded-xl border border-border/60 bg-card/60 p-6">
                <h3 className="font-bold text-foreground text-base mb-2">{faq.q}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Explore Other Use Cases ─────────────────────────────────── */}
      <section className="border-t border-border/60 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between mb-8">
            <h2 className="text-xl font-bold tracking-tight sm:text-2xl">Explore More Use Cases</h2>
            <Link
              href="/use-cases"
              className="text-sm font-medium text-brand-text hover:underline flex items-center gap-1"
            >
              View all 10 use cases <ArrowRight className="size-4" />
            </Link>
          </div>

          <div className="grid gap-6 sm:grid-cols-3">
            {otherUseCases.map((other) => (
              <Link
                key={other.slug}
                href={`/use-cases/${other.slug}`}
                className="group rounded-xl border border-border/60 bg-card/40 p-5 transition-all hover:border-brand/40 hover:bg-card/70 flex flex-col justify-between"
              >
                <div>
                  <span className="text-xs font-semibold text-brand-text">{other.badge}</span>
                  <h3 className="font-bold text-foreground text-base mt-2 group-hover:text-brand-text transition-colors">
                    {other.shortTitle}
                  </h3>
                  <p className="text-xs text-muted-foreground line-clamp-2 mt-2">
                    {other.description}
                  </p>
                </div>
                <div className="mt-4 flex items-center text-xs font-medium text-brand-text group-hover:translate-x-1 transition-transform">
                  Read use case →
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── Final CTA ──────────────────────────────────────────────── */}
      <section className="border-t border-border/60 bg-gradient-to-b from-card/30 to-background py-16 text-center">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Upgrade your workshop operations today
          </h2>
          <p className="mt-4 text-base text-muted-foreground sm:text-lg">
            Start your 14-day free trial with full access. No credit card required to start.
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
              <Link href="/contact">Talk to Us</Link>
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
