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
  CalendarDays, Smartphone, ChevronRight, ClipboardList, Receipt, Menu,
} from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from "@/components/ui/sheet"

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
      'Revenue by period, technician efficiency, stock turnover and job profitability — the numbers you want when deciding whether to hire or to buy.',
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
            <Link href="#workflow" className={FOCUS_LINK}>Workflow</Link>
            <Link href="/pricing" className={FOCUS_LINK}>Pricing</Link>
            <Link href="/blog" className={FOCUS_LINK}>Blog</Link>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link href="/auth/sign-in">Sign in</Link>
            </Button>
            <Button asChild size="sm" className="hidden sm:inline-flex bg-brand text-brand-foreground hover:bg-brand/90">
              <Link href="/auth/sign-up">
                Get started
                <ArrowRight className="ml-1.5 size-4" aria-hidden="true" />
              </Link>
            </Button>
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="md:hidden">
                  <Menu className="size-5" />
                  <span className="sr-only">Toggle menu</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[80vw] sm:w-[350px] p-6">
                <div className="flex flex-col gap-6 mt-6">
                  <Link href="#features" className="text-lg font-medium">Features</Link>
                  <Link href="#workflow" className="text-lg font-medium">Workflow</Link>
                  <Link href="/pricing" className="text-lg font-medium">Pricing</Link>
                  <Link href="/blog" className="text-lg font-medium">Blog</Link>
                  <div className="h-px bg-border my-2" />
                  <Link href="/auth/sign-in" className="text-lg font-medium text-muted-foreground">Sign in</Link>
                  <Button asChild className="w-full justify-center bg-brand text-brand-foreground">
                    <Link href="/auth/sign-up">Get started</Link>
                  </Button>
                </div>
              </SheetContent>
            </Sheet>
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
            <p className="mb-7 inline-flex items-center gap-2 rounded-full border border-brand/30 bg-brand/10 px-4 py-2 text-xs font-semibold text-brand-text sm:text-sm shadow-[0_0_15px_rgba(var(--brand-rgb),0.2)]">
              <span className="size-2 rounded-full bg-brand motion-safe:animate-ping" aria-hidden="true" />
              Workshop repair management, built for the bay
            </p>

            <h1 className="text-balance text-4xl font-extrabold tracking-tight sm:text-6xl lg:text-7xl">
              Run your workshop <span className="text-transparent bg-clip-text bg-gradient-to-r from-brand to-orange-400">with precision.</span>
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              Work orders, invoicing, customers, vehicles and stock in one place,
              so the job sheet, the front desk and the invoice never disagree.
            </p>

            <div className="mt-10 flex flex-col items-stretch justify-center gap-4 sm:flex-row sm:items-center">
              <Button asChild size="lg" className="h-14 rounded-full bg-brand px-8 text-base font-semibold text-brand-foreground shadow-lg shadow-brand/30 hover:shadow-brand/50 hover:-translate-y-0.5 transition-all duration-300">
                <Link href="/auth/sign-up">Create an account</Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-14 rounded-full px-8 text-base font-semibold hover:bg-muted transition-all duration-300">
                <Link href="/auth/sign-in?demo=1">
                  Explore the demo
                  <ChevronRight className="ml-1.5 size-5" aria-hidden="true" />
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
                <li key={label} className="group flex flex-col items-center gap-3 p-4 rounded-2xl transition-all duration-300 hover:bg-card/50 hover:shadow-lg border border-transparent hover:border-border/50 cursor-default">
                  <div className="p-3 rounded-full bg-secondary group-hover:bg-brand/10 transition-colors">
                    <Icon className="size-6 text-muted-foreground group-hover:text-brand-text transition-colors" aria-hidden="true" />
                  </div>
                  <span className="text-sm font-semibold">{label}</span>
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
                  'group relative overflow-hidden rounded-3xl border border-border/50 bg-card/40 backdrop-blur-sm p-8 transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl hover:shadow-brand/10 hover:border-brand/40',
                  wide ? 'lg:col-span-2' : '',
                ].join(' ')}
              >
                <div className="absolute inset-0 bg-gradient-to-br from-brand/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                <div className="relative z-10">
                  <span className="mb-6 inline-flex size-14 items-center justify-center rounded-2xl bg-secondary/80 text-foreground transition-all duration-500 group-hover:bg-brand group-hover:text-brand-foreground group-hover:scale-110 group-hover:shadow-[0_0_20px_rgba(var(--brand-rgb),0.4)]">
                    <Icon className="size-6" aria-hidden="true" />
                  </span>
                  <h3 className="mb-3 text-xl font-bold tracking-tight">{title}</h3>
                  <p className="text-pretty leading-relaxed text-muted-foreground">{body}</p>
                </div>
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
                  <li key={title} className="group flex gap-6 p-4 -ml-4 rounded-2xl transition-colors hover:bg-card/40 border border-transparent hover:border-border/50">
                    <span className="mt-1 inline-flex size-14 shrink-0 items-center justify-center rounded-2xl border border-brand/20 bg-brand/5 text-brand-text transition-all duration-300 group-hover:bg-brand group-hover:text-brand-foreground group-hover:shadow-lg group-hover:shadow-brand/20">
                      <Icon className="size-6" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="mb-2 text-lg font-bold">{title}</h3>
                      <p className="text-pretty leading-relaxed text-muted-foreground">{body}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative group lg:mt-0 mt-12 hidden sm:block">
              <div aria-hidden="true" className="absolute -inset-8 -z-10 rounded-[3rem] bg-brand/20 blur-3xl transition-all duration-700 group-hover:bg-brand/30 group-hover:blur-2xl" />
              <div className="overflow-hidden rounded-2xl border border-border/60 bg-background p-3 shadow-2xl transition-transform duration-700 group-hover:scale-[1.02]">
                <div className="rounded-xl overflow-hidden border border-border/40 bg-card aspect-[16/10] flex flex-col">
                  {/* Fake UI Header */}
                  <div className="h-12 border-b border-border/50 flex items-center px-4 gap-4 bg-muted/30">
                    <div className="flex gap-1.5">
                      <div className="size-3 rounded-full bg-red-500/80" />
                      <div className="size-3 rounded-full bg-yellow-500/80" />
                      <div className="size-3 rounded-full bg-green-500/80" />
                    </div>
                    <div className="h-6 w-48 bg-background rounded-md border border-border/50 flex items-center px-2">
                      <div className="h-2 w-24 bg-muted-foreground/30 rounded-full" />
                    </div>
                  </div>
                  {/* Fake UI Body */}
                  <div className="flex-1 p-6 flex gap-6 bg-gradient-to-br from-background to-muted/20">
                    <div className="w-1/3 flex flex-col gap-4">
                      <div className="h-8 w-32 bg-brand/10 rounded-lg flex items-center px-3">
                        <div className="h-3 w-16 bg-brand/60 rounded-full" />
                      </div>
                      <div className="flex-1 bg-background rounded-xl border border-border/50 p-4 space-y-4">
                        <div className="h-4 w-3/4 bg-muted rounded-full" />
                        <div className="h-4 w-1/2 bg-muted rounded-full" />
                        <div className="h-4 w-5/6 bg-muted rounded-full" />
                      </div>
                    </div>
                    <div className="flex-1 flex flex-col gap-4">
                      <div className="flex gap-4">
                        <div className="h-24 flex-1 bg-background rounded-xl border border-border/50 p-4 flex flex-col justify-between">
                          <div className="h-3 w-20 bg-muted rounded-full" />
                          <div className="h-6 w-16 bg-foreground/80 rounded-full" />
                        </div>
                        <div className="h-24 flex-1 bg-background rounded-xl border border-border/50 p-4 flex flex-col justify-between">
                          <div className="h-3 w-20 bg-muted rounded-full" />
                          <div className="h-6 w-24 bg-brand/80 rounded-full" />
                        </div>
                      </div>
                      <div className="flex-1 bg-background rounded-xl border border-border/50 p-4">
                        <div className="space-y-4">
                          <div className="h-10 border-b border-border/50 flex items-center justify-between">
                            <div className="h-3 w-32 bg-muted rounded-full" />
                            <div className="h-5 w-16 bg-emerald-500/20 rounded-full" />
                          </div>
                          <div className="h-10 border-b border-border/50 flex items-center justify-between">
                            <div className="h-3 w-40 bg-muted rounded-full" />
                            <div className="h-5 w-16 bg-amber-500/20 rounded-full" />
                          </div>
                          <div className="h-10 border-b border-border/50 flex items-center justify-between">
                            <div className="h-3 w-24 bg-muted rounded-full" />
                            <div className="h-5 w-16 bg-emerald-500/20 rounded-full" />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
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
              <div key={q} className="group rounded-2xl border border-border/50 bg-card/40 p-8 transition-all duration-300 hover:bg-card/80 hover:shadow-md hover:border-border">
                <dt className="mb-3 text-lg font-bold text-foreground group-hover:text-brand-text transition-colors">{q}</dt>
                <dd className="text-pretty leading-relaxed text-muted-foreground">{a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ── Closing call to action ─────────────────────────────────── */}
      <section className="py-20 sm:py-24">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-[2.5rem] bg-card px-6 py-20 text-center sm:px-16 border border-brand/20 shadow-2xl shadow-brand/10">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-20 bg-gradient-to-br from-brand/40 via-transparent to-transparent"
            />
            <div className="relative z-10">
              <h2 className="text-balance text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
                Ready to get the paperwork off the bench?
              </h2>
              <p className="mx-auto mt-6 max-w-2xl text-pretty text-muted-foreground sm:text-xl">
                Set up your workshop, import your customers, and raise your first
                job today.
              </p>
              <Button asChild size="lg" className="mt-10 h-14 rounded-full bg-brand px-10 text-lg font-bold text-brand-foreground shadow-xl shadow-brand/20 hover:shadow-brand/40 hover:scale-105 transition-all duration-300">
                <Link href="/auth/sign-up">
                  Create an account
                  <ArrowRight className="ml-2 size-5" aria-hidden="true" />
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
