import type { Metadata } from 'next'
import Link from 'next/link'
import Image from 'next/image'
import { Button } from '@/components/ui/button'
import { AuthLogo } from '@/components/auth-logo'
import {
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TAGLINE,
  absoluteUrl,
  faqSchema,
  jsonLd,
  organizationSchema,
  softwareSchema,
  websiteSchema,
} from '@/lib/seo'
import {
  ArrowRight, Shield, BarChart3, Wrench, Users, Package,
  CalendarDays, Smartphone, ChevronRight, ClipboardList, Receipt,
} from 'lucide-react'

/**
 * Colour discipline on this page: surfaces are ink, type is foreground or
 * muted, and `brand` -- the logo red -- is rationed to the few things that are
 * genuinely the most important on the screen: the primary call to action, the
 * status dot, and one accent word in the headline.
 *
 * It is deliberately not used to decorate feature tiles. The previous version
 * gave each tile its own chart colour (emerald, amber, violet), which meant
 * nothing on the page read as more important than anything else.
 */

const FEATURES = [
  {
    icon: Wrench,
    title: 'Work orders that keep up with the bay',
    body:
      'Raise a job, assign a technician, add parts and log labour without leaving the page. Status changes reach the front desk the moment they happen.',
    wide: true,
  },
  {
    icon: Package,
    title: 'Inventory control',
    body: 'Stock levels that move with the job sheet, low-stock alerts, and part lookup that does not make you guess at supplier codes.',
  },
  {
    icon: Users,
    title: 'Customer records',
    body: 'Every vehicle, every previous job and every invoice against the person who owns it, instead of a paper history in a filing cabinet.',
  },
  {
    icon: BarChart3,
    title: 'Reporting that answers real questions',
    body:
      'Revenue by period, technician efficiency, stock turnover and job profitability -- the numbers you want when deciding whether to hire or to buy.',
    wide: true,
  },
]

const CAPABILITIES = [
  {
    icon: Shield,
    title: 'Self-hosted or managed',
    body: 'Run it on your own infrastructure and keep the database in your building, or let us host it. The application is identical either way.',
  },
  {
    icon: Smartphone,
    title: 'Customer portal',
    body: 'Customers approve quotes, follow job progress and settle invoices from a link, with no account to create and no app to install.',
  },
  {
    icon: CalendarDays,
    title: 'Scheduling',
    body: 'Drag jobs across bays and days. Capacity is visible before you promise a car back, rather than after.',
  },
]

const FAQS = [
  {
    q: 'How long does it take to get started?',
    a: 'Most workshops are running the same day. Customers, vehicles and parts import from a spreadsheet, so you are not retyping records you already have.',
  },
  {
    q: 'Does it work on a tablet in the workshop?',
    a: 'Yes. The interface is built for touch as well as for a desk, so a technician can update a job from the bay and the front desk sees it immediately.',
  },
  {
    q: 'Who can see my data?',
    a: 'Traffic is encrypted in transit and every record is scoped to your organisation. If you would rather not depend on anyone else at all, the self-hosted option keeps the database entirely under your control.',
  },
  {
    q: 'What happens if we get stuck?',
    a: 'Support is available by email and the documentation covers the day-to-day workflows. Larger plans include priority response.',
  },
]

const FOOTER_SECTIONS = [
  {
    heading: 'Product',
    links: [
      { label: 'Features', href: '#features' },
      { label: 'Pricing', href: '/pricing' },
      { label: 'Blog', href: '/blog' },
      { label: 'Customer portal', href: '/portal' },
    ],
  },
  {
    heading: 'Company',
    links: [
      { label: 'Contact', href: '/contact' },
      { label: 'Terms of service', href: '/terms' },
      { label: 'Privacy policy', href: '/privacy' },
    ],
  },
  {
    heading: 'Account',
    links: [
      { label: 'Sign in', href: '/auth/sign-in' },
      { label: 'Create an account', href: '/auth/sign-up' },
    ],
  },
]

/**
 * The home page had no metadata of its own, so it inherited the root title
 * and description -- which meant the one page most likely to rank described
 * itself in the same words as every authenticated screen behind the login.
 */
export const metadata: Metadata = {
  title: `${SITE_NAME} - ${SITE_TAGLINE}`,
  description: SITE_DESCRIPTION,
  alternates: { canonical: absoluteUrl('/') },
  openGraph: {
    type: 'website',
    url: absoluteUrl('/'),
    title: `${SITE_NAME} - ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
  },
}

const FOCUS_LINK =
  'rounded-md transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand'

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-brand/25">
      {/*
        Organization, WebSite and SoftwareApplication describe the entity;
        FAQPage is built from the same FAQS array the page renders, so the
        markup can never drift from the visible answers. Google treats markup
        that does not match the page as a violation, which is exactly what
        hand-maintaining a second copy invites.
      */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(organizationSchema()) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(websiteSchema()) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(softwareSchema()) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(faqSchema(FAQS)) }}
      />
      {/* ── Navigation ─────────────────────────────────────────────── */}
      <header className="fixed inset-x-0 top-0 z-50 border-b border-border/60 bg-background/80 backdrop-blur-xl">
        <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            aria-label="WRMS Pro home"
            className="flex items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
          >
            <AuthLogo alt="WRMS Pro" />
          </Link>

          <div className="hidden items-center gap-8 text-sm font-medium text-muted-foreground md:flex">
            <Link href="#features" className={FOCUS_LINK}>Features</Link>
            <Link href="#workflow" className={FOCUS_LINK}>How it works</Link>
            <Link href="/blog" className={FOCUS_LINK}>Blog</Link>
            <Link href="/pricing" className={FOCUS_LINK}>Pricing</Link>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link href="/auth/sign-in">Sign in</Link>
            </Button>
            <Button asChild size="sm" className="bg-brand text-brand-foreground hover:bg-brand/90">
              <Link href="/auth/sign-up">
                Get started
                <ArrowRight className="ml-1.5 size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </nav>
      </header>

      {/* ── Hero ───────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden pt-28 pb-20 sm:pt-36 lg:pt-44 lg:pb-28">
        {/*
          One still wash of brand colour. The previous version animated two
          600px blurred circles forever, which repaints on every frame and
          honoured no motion preference.
        */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[38rem] opacity-15 [background:radial-gradient(60%_50%_at_50%_0%,var(--brand)_0%,transparent_70%)]"
        />

        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="mb-7 inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-3.5 py-1.5 text-xs font-medium text-muted-foreground sm:text-sm">
              <span className="size-1.5 rounded-full bg-brand motion-safe:animate-pulse" aria-hidden="true" />
              Workshop repair management, built for the bay
            </p>

            <h1 className="text-balance text-4xl font-extrabold tracking-tight sm:text-6xl lg:text-7xl">
              Run your workshop <span className="text-brand-text">with precision.</span>
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              Work orders, invoicing, customers, vehicles and stock in one place,
              so the job sheet, the front desk and the invoice never disagree.
            </p>

            <div className="mt-10 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              <Button asChild size="lg" className="h-12 bg-brand px-7 text-base text-brand-foreground hover:bg-brand/90">
                <Link href="/auth/sign-up">Create an account</Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-12 px-7 text-base">
                <Link href="/auth/sign-in?demo=1">
                  Explore the demo
                  <ChevronRight className="ml-1.5 size-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>

            {/*
              What the product actually covers. This replaces a "trusted by"
              row of four invented client brands.
            */}
            <ul className="mx-auto mt-16 grid max-w-2xl grid-cols-2 gap-x-6 gap-y-8 border-t border-border pt-10 sm:grid-cols-4">
              {[
                { icon: ClipboardList, label: 'Work orders' },
                { icon: Receipt, label: 'Invoices and quotes' },
                { icon: Package, label: 'Parts and stock' },
                { icon: CalendarDays, label: 'Scheduling' },
              ].map(({ icon: Icon, label }) => (
                <li key={label} className="flex flex-col items-center gap-2">
                  <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
                  <span className="text-sm font-medium">{label}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ── Features ───────────────────────────────────────────────── */}
      <section id="features" className="scroll-mt-16 border-y border-border bg-card/30 py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-14 max-w-2xl text-center">
            <h2 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">
              Everything the front desk and the bay both need
            </h2>
            <p className="mt-4 text-pretty text-muted-foreground">
              One record per vehicle, one source of truth per job, and no second
              system to keep in step with the first.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body, wide }) => (
              <article
                key={title}
                className={[
                  'group rounded-2xl border border-border bg-card p-7 transition-colors hover:border-brand/40',
                  wide ? 'lg:col-span-2' : '',
                ].join(' ')}
              >
                <span className="mb-5 inline-flex size-11 items-center justify-center rounded-xl bg-secondary text-foreground transition-colors group-hover:bg-brand group-hover:text-brand-foreground">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <h3 className="mb-2 text-lg font-semibold">{title}</h3>
                <p className="text-pretty leading-relaxed text-muted-foreground">{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ── How it works ───────────────────────────────────────────── */}
      <section id="workflow" className="scroll-mt-16 py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-14 lg:grid-cols-2 lg:gap-16">
            <div>
              <h2 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">
                Fast where it matters, predictable where it counts
              </h2>
              <p className="mt-4 text-pretty leading-relaxed text-muted-foreground">
                The parts of the day you repeat forty times need to be quick. The
                parts that touch money need to be dull and reliable.
              </p>

              <ul className="mt-10 space-y-8">
                {CAPABILITIES.map(({ icon: Icon, title, body }) => (
                  <li key={title} className="flex gap-5">
                    <span className="mt-0.5 inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-brand-text">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="mb-1.5 font-semibold">{title}</h3>
                      <p className="text-pretty leading-relaxed text-muted-foreground">{body}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative">
              <div aria-hidden="true" className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-brand/10 blur-3xl" />
              <div className="overflow-hidden rounded-2xl border border-border bg-card p-2 shadow-2xl">
                <Image
                  src="/hero-mockup.jpg"
                  alt="The WRMS Pro dashboard showing open work orders and workshop activity"
                  width={1920}
                  height={1080}
                  className="h-auto w-full rounded-xl object-cover"
                  sizes="(min-width: 1024px) 44rem, 100vw"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── FAQ ────────────────────────────────────────────────────── */}
      <section className="border-t border-border bg-card/30 py-20 sm:py-24">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <h2 className="mb-12 text-balance text-center text-3xl font-bold tracking-tight sm:text-4xl">
            Questions worth asking first
          </h2>
          <dl className="space-y-4">
            {FAQS.map(({ q, a }) => (
              <div key={q} className="rounded-xl border border-border bg-card p-6">
                <dt className="mb-2 font-semibold">{q}</dt>
                <dd className="text-pretty leading-relaxed text-muted-foreground">{a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ── Closing call to action ─────────────────────────────────── */}
      <section className="py-20 sm:py-24">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-3xl border border-border bg-card px-6 py-16 text-center sm:px-16">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-56 opacity-15 [background:radial-gradient(60%_100%_at_50%_0%,var(--brand)_0%,transparent_75%)]"
            />
            <div className="relative">
              <h2 className="text-balance text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
                Ready to get the paperwork off the bench?
              </h2>
              <p className="mx-auto mt-5 max-w-xl text-pretty text-muted-foreground sm:text-lg">
                Set up your workshop, import your customers, and raise your first
                job today.
              </p>
              <Button asChild size="lg" className="mt-9 h-12 bg-brand px-8 text-base text-brand-foreground hover:bg-brand/90">
                <Link href="/auth/sign-up">
                  Create an account
                  <ArrowRight className="ml-1.5 size-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* ── Footer ─────────────────────────────────────────────────── */}
      <footer className="border-t border-border py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
            <div className="col-span-2 md:col-span-1">
              <AuthLogo alt="WRMS Pro" />
              <p className="mt-5 max-w-xs text-pretty text-sm leading-relaxed text-muted-foreground">
                Workshop repair management software for automotive service
                businesses.
              </p>
            </div>

            {FOOTER_SECTIONS.map(({ heading, links }) => (
              <div key={heading}>
                <h3 className="mb-4 text-sm font-semibold">{heading}</h3>
                <ul className="space-y-3 text-sm text-muted-foreground">
                  {links.map(({ label, href }) => (
                    <li key={label}>
                      <Link href={href} className={FOCUS_LINK}>{label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-12 border-t border-border pt-8">
            <p className="text-sm text-muted-foreground">
              &copy; {new Date().getFullYear()} WRMS Pro. All rights reserved.
            </p>
          </div>
        </div>
      </footer>
    </div>
  )
}
