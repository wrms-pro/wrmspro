import type { Metadata } from 'next'
import { PLAN_PRICING } from '@/lib/pricing'
import { annualBillingAdvertised } from '@/lib/annual-billing'
import Link from 'next/link'
import Image from 'next/image'
import { Button } from '@/components/ui/button'
import { AuthLogo } from '@/components/auth-logo'
import { AuthButtons } from './auth-buttons'
import {
  absoluteUrl,
  faqSchema,
  jsonLd,
  localBusinessSchema,
  organizationSchema,
  softwareSchema,
  websiteSchema,
} from '@/lib/seo'
import {
  ArrowRight,
  BarChart3,
  Wrench,
  Users,
  Package,
  CalendarDays,
  Smartphone,
  ChevronRight,
  ClipboardList,
  Receipt,
  Menu,
  CheckCircle2,
  Car,
  MessageSquare,
  ClipboardCheck,
  Columns3,
  Bell,
  FileText,
  Disc3,
  Server,
  Globe,
  Zap,
  TrendingUp,
  Clock,
  ShieldCheck,
  Star,
  ArrowUpRight,
  Truck,
} from 'lucide-react'
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet'
import { SITE_CONTACT } from '@/lib/site-contact'

/**
 * Homepage — WRMS Pro
 *
 * Design philosophy:
 * Product-led marketing. Every claim is backed by a visual.
 * The workshop owner should recognise their own operation
 * within 30 seconds of landing here.
 *
 * Colour: Brand red (--brand) is rationed to the primary CTA,
 * key accent words, and active states only. This ensures the
 * most important thing on the page always reads as the most
 * important thing.
 */

const VERIFIED_FEATURES = [
  {
    icon: ClipboardList,
    title: 'Work orders built for the bay',
    body: 'Create a job, assign a technician, add parts and log labour without leaving the page. Status updates reach the front desk the moment they happen.',
    badge: 'Core',
  },
  {
    icon: Car,
    title: 'Customers and vehicles, connected',
    body: 'Every vehicle, every previous job and every invoice against the person who owns it. Find the full service history before the car is even off the hoist.',
    badge: 'Core',
  },
  {
    icon: CalendarDays,
    title: 'Schedule before you promise',
    body: 'See bays, technicians and upcoming capacity on one screen. Know what is booked before you tell a customer when their car will be ready.',
    badge: 'Scheduling',
  },
  {
    icon: Columns3,
    title: 'Work board — the view from the floor',
    body: 'Drag jobs across status columns as work progresses. Every technician can see what is assigned, what is next, and what is waiting on parts.',
    badge: 'Operations',
  },
  {
    icon: Package,
    title: 'Parts and stock that move with the job',
    body: 'Stock levels adjust as parts are consumed. Low-stock visibility before the job starts, not after the car is apart and the part is not in the shed.',
    badge: 'Inventory',
  },
  {
    icon: FileText,
    title: 'Quotes that become invoices',
    body: 'Build a quote, send it for approval, complete the work, raise the invoice. One connected flow — no retyping, no version confusion.',
    badge: 'Billing',
  },
  {
    icon: ClipboardCheck,
    title: 'Vehicle inspections',
    body: 'Document the condition of every vehicle coming in. Capture findings, attach notes, and keep a record tied to the work order.',
    badge: 'Workflow',
  },
  {
    icon: Globe,
    title: 'Customer portal',
    body: 'Customers approve quotes, follow job progress and access their documents from a link you send. No account to create, no app to install.',
    badge: 'Customer',
  },
  {
    icon: BarChart3,
    title: 'Reports that answer real questions',
    body: 'Revenue by period, job profitability, stock turnover and technician performance — the numbers a workshop owner actually needs.',
    badge: 'Insights',
  },
  {
    icon: MessageSquare,
    title: 'SMS, WhatsApp and Telegram',
    body: 'Reach customers through the channel they actually use. Send job updates, appointment reminders and invoices directly from the platform.',
    badge: 'Messaging',
  },
  {
    icon: Bell,
    title: 'Automated reminders',
    body: 'Set service reminders and appointment follow-ups that send themselves. Keep vehicles returning without the manual follow-up.',
    badge: 'Automation',
  },
  {
    icon: Disc3,
    title: 'Tyre hotel',
    body: 'Track seasonal tyre sets in storage, tied to the customer and vehicle. Know exactly what is in the rack and when it needs to go back on.',
    badge: 'Module',
  },
]

const WORKFLOW_STEPS = [
  {
    step: '01',
    label: 'Customer arrives',
    detail: 'Find or create the customer record in seconds',
    icon: Users,
  },
  {
    step: '02',
    label: 'Find the vehicle',
    detail: 'Full history, previous jobs and notes — all connected',
    icon: Car,
  },
  {
    step: '03',
    label: 'Open a work order',
    detail: 'Assign a technician, describe the job, set a due date',
    icon: ClipboardList,
  },
  {
    step: '04',
    label: 'Schedule the work',
    detail: 'See bay capacity and book the right time slot',
    icon: CalendarDays,
  },
  {
    step: '05',
    label: 'Track in the bay',
    detail: 'Technicians update from the floor as they work',
    icon: Wrench,
  },
  {
    step: '06',
    label: 'Add parts and labour',
    detail: 'Stock adjusts automatically, labour is logged to the job',
    icon: Package,
  },
  {
    step: '07',
    label: 'Send for approval',
    detail: 'Customer reviews and approves the quote from their phone',
    icon: Smartphone,
  },
  {
    step: '08',
    label: 'Invoice and done',
    detail: 'One click from completed job to customer invoice',
    icon: Receipt,
  },
]

const FAQS = [
  {
    q: 'Is WRMS Pro GST-compliant for Australian workshops?',
    a: 'Yes, 100%. WRMS Pro natively calculates 10% Australian GST, produces ATO-compliant tax invoices, supports Australian Business Numbers (ABN), and generates GST breakdown reports ready for BAS submission.',
  },
  {
    q: 'Does WRMS Pro support Australian Consumer Law (ACL) warranty requirements?',
    a: 'Yes. WRMS Pro includes built-in statutory warranty tracking, mandatory ACL consumer guarantee statements on invoices, and digital inspection audit trails.',
  },
  {
    q: 'How long does it take to get started?',
    a: 'Most workshops are running the same day. Customers, vehicles and parts import from a spreadsheet, so you are not retyping records you already have.',
  },
  {
    q: 'Does it work on a tablet in the workshop?',
    a: 'Yes. The interface is built for touch as well as for a desk, so a technician can update a job from the bay and the front desk sees it immediately. It also installs as a PWA on any device.',
  },
  {
    q: 'Who can see my data?',
    a: 'Traffic is encrypted in transit and every record is scoped to your organisation. If you would rather not depend on anyone else at all, the self-hosted option keeps the database entirely under your control.',
  },
  {
    q: 'What happens if we get stuck?',
    a: 'Support is available by email and the documentation covers the day-to-day workflows. Larger plans include priority response.',
  },
  {
    q: 'Can I manage multiple workshops?',
    a: 'Yes. The Team and Large plans support multiple organisations under one account. Each workshop keeps its own data, customers and staff.',
  },
  {
    q: 'What is the customer portal?',
    a: 'It is a link you send the customer. They can review a quote, approve it, follow job progress and access their documents. No login to create, no app to install — just a link.',
  },
  {
    q: 'Is there a mobile app?',
    a: 'WRMS Pro is a progressive web app, which means it installs directly on any phone, tablet or desktop from the browser. Technicians use it from the floor on a tablet; the front desk uses it on a computer.',
  },
  {
    q: 'What messaging channels does it support?',
    a: 'SMS, WhatsApp and Telegram are all supported natively. You can send job updates, appointment reminders and invoice links through whichever channel your customers prefer.',
  },
]

const FOOTER_SECTIONS = [
  {
    heading: 'Product',
    links: [
      { label: 'Features', href: '#features' },
      { label: 'How it works', href: '#workflow' },
      { label: 'Use Cases', href: '/use-cases' },
      { label: 'Pricing', href: '/pricing' },
      { label: 'Blog', href: '/blog' },
    ],
  },
  {
    heading: 'Platform',
    links: [
      { label: 'Self-hosted', href: '#hosting' },
      { label: 'Managed hosting', href: '#hosting' },
      { label: 'Customer portal', href: '#features' },
      { label: 'API access', href: '#features' },
    ],
  },
  {
    heading: 'Company',
    links: [
      { label: 'Contact', href: '/contact' },
      { label: 'Documentation', href: '/docs' },
      { label: 'Terms of service', href: '/terms' },
      { label: 'Privacy policy', href: '/privacy' },
    ],
  },
  {
    heading: 'Account',
    links: [
      { label: 'Sign in', href: '/auth/sign-in' },
      { label: 'Start free trial', href: '/auth/sign-up' },
    ],
  },
]

export const metadata: Metadata = {
  title: 'WRMS Pro | #1 Workshop Management Software in Australia',
  description:
    'Streamline your auto repair shop with WRMS Pro. Work orders, invoicing, and digital inspections built for Australian workshops. GST-compliant and ACL-ready.',
  alternates: { canonical: absoluteUrl('/') },
  openGraph: {
    type: 'website',
    url: absoluteUrl('/'),
    title: 'WRMS Pro | #1 Workshop Management Software in Australia',
    description:
      'Streamline your auto repair shop with WRMS Pro. Work orders, invoicing, and digital inspections built for Australian workshops. GST-compliant and ACL-ready.',
    images: [{ url: absoluteUrl('/images/wrms_opengraph.png'), width: 1200, height: 630 }],
  },
  keywords: [
    'workshop management software',
    'auto repair software Australia',
    'mechanic software Sydney',
    'workshop management system',
    'automotive workshop software Australia',
    'mechanic workshop software',
    'car service software Australia',
    'invoicing software for mechanics Australia',
    'digital vehicle inspections Australia',
    'GST compliant workshop software',
    'repair shop software',
  ],
}

const FOCUS_LINK =
  'rounded-md transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand'

export default function LandingPage() {
  // Yearly prices only once they can be bought; see annualBillingAdvertised.
  const showAnnual = annualBillingAdvertised()
  // Demo CTA hidden — keep code intact for easy re-enabling.
  // "Try live demo" needs a demo site (DEMO_MODE=true, its own database) to
  // point at. Without one the button led to the ordinary sign-in page, so it
  // becomes "See pricing" until NEXT_PUBLIC_DEMO_URL names that site.
  const showDemoUi = false
  const demoUrl = showDemoUi ? process.env.NEXT_PUBLIC_DEMO_URL?.replace(/\/+$/, '') : undefined
  const secondaryCta = demoUrl
    ? { href: `${demoUrl}/auth/sign-in?demo=1`, label: 'Try live demo' }
    : { href: '/pricing', label: 'See pricing' }
  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-brand/25">
      {/* ── Structured data ─────────────────────────────────────────── */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(organizationSchema()) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(localBusinessSchema()) }}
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
            <Link href="#features" className={FOCUS_LINK}>
              Features
            </Link>
            <Link href="#workflow" className={FOCUS_LINK}>
              How it works
            </Link>
            <Link href="/use-cases" className={FOCUS_LINK}>
              Use Cases
            </Link>
            <Link href="#hosting" className={FOCUS_LINK}>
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
                  <Link href="#features" className="text-lg font-medium">
                    Features
                  </Link>
                  <Link href="#workflow" className="text-lg font-medium">
                    How it works
                  </Link>
                  <Link href="/use-cases" className="text-lg font-medium text-brand-text">
                    Use Cases
                  </Link>
                  <Link href="#hosting" className="text-lg font-medium">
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
      {/* The one main landmark: everything between the header and the footer. */}
      <main id="main-content">
        {/* ── Hero ────────────────────────────────────────────────────── */}
        <section
          className="relative overflow-hidden pt-20 pb-0 sm:pt-28 lg:pt-32"
          aria-labelledby="hero-heading"
        >
          {/* Ambient background glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[50rem] opacity-20 [background:radial-gradient(65%_55%_at_50%_0%,var(--brand)_0%,transparent_70%)]"
          />

          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            {/* Hero text */}
            <div className="mx-auto max-w-4xl text-center">
              <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-brand/30 bg-brand/10 px-4 py-1.5 text-xs font-semibold text-brand-text sm:text-sm">
                <span
                  className="size-1.5 rounded-full bg-brand motion-safe:animate-ping"
                  aria-hidden="true"
                />
                Workshop management software, built for Australian service businesses
              </p>

              <h1
                id="hero-heading"
                className="text-balance text-4xl font-extrabold tracking-tight sm:text-6xl lg:text-7xl"
              >
                Run your workshop{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-brand via-orange-400 to-brand">
                  with precision.
                </span>
              </h1>

              <p className="mx-auto mt-6 max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-xl">
                Connect jobs, customers, vehicles, parts, scheduling, quotes and invoices in one
                workshop management platform. The job sheet, the front desk and the invoice always
                agree.
              </p>

              <div className="mt-10 flex flex-col items-stretch justify-center gap-4 sm:flex-row sm:items-center">
                <Button
                  asChild
                  size="lg"
                  className="h-14 rounded-full bg-brand px-8 text-base font-semibold text-brand-foreground shadow-lg shadow-brand/30 hover:shadow-brand/50 hover:-translate-y-0.5 transition-all duration-300"
                >
                  <Link href="/auth/sign-up">
                    Start free trial
                    <ArrowRight className="ml-2 size-5" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="h-14 rounded-full px-8 text-base font-semibold border-border/60 hover:bg-card/60 transition-all duration-300 hover:-translate-y-0.5"
                >
                  <Link href={secondaryCta.href}>
                    {secondaryCta.label}
                    <ChevronRight className="ml-1.5 size-5" aria-hidden="true" />
                  </Link>
                </Button>
              </div>

              <p className="mt-4 text-xs text-muted-foreground">
                14-day free trial · Full access · Set up in minutes
              </p>
            </div>

            {/* Product screenshot — hero */}
            <div className="relative mt-14 group">
              {/* Glow behind the screenshot */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-x-4 -top-4 bottom-0 -z-10 rounded-[2rem] bg-brand/10 blur-3xl opacity-60"
              />

              {/* Browser chrome wrapper */}
              <div className="overflow-hidden rounded-2xl border border-border/60 bg-card/40 shadow-2xl shadow-black/40 backdrop-blur-sm">
                {/* Browser top bar */}
                <div className="flex h-10 items-center gap-2 border-b border-border/40 bg-card/60 px-4">
                  <div className="flex gap-1.5" aria-hidden="true">
                    <div className="size-3 rounded-full bg-destructive/60" />
                    <div className="size-3 rounded-full bg-warning/60" />
                    <div className="size-3 rounded-full bg-success/60" />
                  </div>
                  <div className="mx-auto flex h-6 w-64 items-center rounded-md bg-background/60 px-3 text-xs text-muted-foreground">
                    app.wrmspro.com.au
                  </div>
                </div>
                {/* The product */}
                <Image
                  src="/marketing/wrms-dashboard.jpg"
                  alt="WRMS Pro dashboard showing work orders, vehicle data and job management for an automotive workshop"
                  width={1400}
                  height={875}
                  className="w-full h-auto"
                  priority
                />
              </div>

              {/* Fade to background at the bottom */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-background to-transparent"
              />
            </div>
          </div>
        </section>

        {/* ── Capability strip ────────────────────────────────────────── */}
        <section className="border-y border-border/40 bg-card/20 py-10">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <p className="mb-8 text-center text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Everything a workshop needs in one connected system
            </p>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
              {[
                { icon: ClipboardList, label: 'Work orders' },
                { icon: Car, label: 'Vehicles' },
                { icon: CalendarDays, label: 'Scheduling' },
                { icon: Columns3, label: 'Work board' },
                { icon: Package, label: 'Parts & stock' },
                { icon: FileText, label: 'Quotes' },
                { icon: Receipt, label: 'Invoices' },
                { icon: BarChart3, label: 'Reports' },
              ].map(({ icon: Icon, label }) => (
                <li
                  key={label}
                  className="flex flex-col items-center gap-2 rounded-xl border border-border/30 bg-card/40 px-3 py-4 text-center"
                >
                  <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
                  <span className="text-xs font-medium">{label}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Problem story ───────────────────────────────────────────── */}
        <section className="py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-brand-text">
                The workshop problem
              </p>
              <h2 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl">
                Running a workshop without connected tools is exhausting
              </h2>
            </div>

            <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  icon: Clock,
                  title: 'Time lost to paperwork',
                  body: 'Writing the same job up twice — once on paper, once in the system — and still not being sure the front desk knows what the bay is doing.',
                },
                {
                  icon: Car,
                  title: 'Vehicle history scattered everywhere',
                  body: 'Previous service notes in a different book, or a system that does not connect the customer to the car to the job to the invoice.',
                },
                {
                  icon: Package,
                  title: 'Parts uncertainty',
                  body: 'Not knowing whether the part is in the shed until the car is already apart. Then the job stalls and the customer is waiting.',
                },
                {
                  icon: CalendarDays,
                  title: 'Scheduling by memory',
                  body: 'Promising a car back on Thursday without knowing what else is booked. Then Thursday arrives and there are three jobs for two bays.',
                },
                {
                  icon: MessageSquare,
                  title: 'Customer communication overhead',
                  body: 'Ringing customers for approvals, leaving messages, waiting for call-backs — and the job sits in the bay while that happens.',
                },
                {
                  icon: BarChart3,
                  title: 'No visibility into the business',
                  body: 'Not knowing which jobs are profitable, which technicians are productive, or where the revenue is actually coming from.',
                },
              ].map(({ icon: Icon, title, body }) => (
                <div
                  key={title}
                  className="group rounded-2xl border border-border/40 bg-card/30 p-7 transition-all duration-300 hover:bg-card/60 hover:border-border/60"
                >
                  <div className="mb-4 inline-flex size-10 items-center justify-center rounded-xl bg-destructive/10">
                    <Icon className="size-5 text-destructive-text" aria-hidden="true" />
                  </div>
                  <h3 className="mb-2 font-semibold text-foreground">{title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── One connected system ────────────────────────────────────── */}
        <section className="border-y border-border/40 bg-card/20 py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-brand-text">
                The WRMS approach
              </p>
              <h2 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl">
                One connected system for the whole workshop
              </h2>
              <p className="mt-5 text-pretty text-muted-foreground sm:text-lg">
                From the moment a car arrives to the moment the invoice is paid, every piece of
                information lives in one place. No separate systems, no re-entry, no guessing.
              </p>
            </div>

            {/* Workflow diagram */}
            <div className="mt-14 overflow-hidden rounded-2xl border border-border/40 bg-card/40 p-2 shadow-xl">
              <Image
                src="/marketing/wrms-workflow.jpg"
                alt="WRMS Pro connected workflow: Customer to Vehicle to Work Order to Technician to Parts to Invoice"
                width={1400}
                height={700}
                className="w-full h-auto rounded-xl"
              />
            </div>

            {/* Connected benefits */}
            <div className="mt-10 grid gap-4 sm:grid-cols-3">
              {[
                {
                  icon: Zap,
                  title: 'One record per job',
                  body: 'The work order connects the customer, the vehicle, the technician, the parts and the invoice. Nothing gets lost between them.',
                },
                {
                  icon: TrendingUp,
                  title: 'Real-time across the workshop',
                  body: 'When a technician updates a job in the bay, the front desk sees it instantly. No phone calls, no shouting across the floor.',
                },
                {
                  icon: ShieldCheck,
                  title: 'Nothing falls through',
                  body: 'Parts connected to the job. Labour logged against the work order. Invoices that match what was done.',
                },
              ].map(({ icon: Icon, title, body }) => (
                <div
                  key={title}
                  className="flex gap-4 rounded-xl border border-border/30 bg-card/30 p-6"
                >
                  <div className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand/10">
                    <Icon className="size-5 text-brand-text" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="mb-1 font-semibold">{title}</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── How it works ────────────────────────────────────────────── */}
        <section
          id="workflow"
          className="scroll-mt-20 py-20 sm:py-28"
          aria-labelledby="workflow-heading"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-brand-text">
                The complete workflow
              </p>
              <h2
                id="workflow-heading"
                className="text-balance text-3xl font-bold tracking-tight sm:text-4xl"
              >
                From car arriving to invoice paid — every step in WRMS
              </h2>
            </div>

            <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {WORKFLOW_STEPS.map(({ step, label, detail, icon: Icon }) => (
                <div
                  key={step}
                  className="group relative rounded-2xl border border-border/40 bg-card/40 p-6 transition-all duration-300 hover:border-brand/30 hover:bg-card/60 hover:-translate-y-1 hover:shadow-lg hover:shadow-brand/5"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <span className="text-3xl font-black text-brand-text/80 group-hover:text-brand-text transition-colors">
                      {step}
                    </span>
                    <div className="inline-flex size-10 items-center justify-center rounded-xl bg-secondary/80 group-hover:bg-brand/10 transition-colors">
                      <Icon
                        className="size-5 text-muted-foreground group-hover:text-brand-text transition-colors"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                  <h3 className="mb-1.5 font-bold">{label}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Feature stories ─────────────────────────────────────────── */}
        <section
          id="features"
          className="scroll-mt-20 border-t border-border/40 bg-card/20 py-20 sm:py-28"
          aria-labelledby="features-heading"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto mb-16 max-w-3xl text-center">
              <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-brand-text">
                What is inside
              </p>
              <h2
                id="features-heading"
                className="text-balance text-3xl font-bold tracking-tight sm:text-4xl"
              >
                Everything the front desk and the bay both need
              </h2>
              <p className="mt-5 text-pretty text-muted-foreground">
                One source of truth per job, one record per vehicle, no second system to keep in
                step with the first.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {VERIFIED_FEATURES.map(({ icon: Icon, title, body, badge }) => (
                <article
                  key={title}
                  className="group relative overflow-hidden rounded-2xl border border-border/40 bg-card/40 p-7 transition-all duration-400 hover:-translate-y-1.5 hover:shadow-xl hover:shadow-brand/8 hover:border-brand/30"
                >
                  <div className="absolute inset-0 bg-gradient-to-br from-brand/4 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-400" />
                  <div className="relative z-10">
                    <div className="mb-5 flex items-center justify-between">
                      <span className="inline-flex size-12 items-center justify-center rounded-xl bg-secondary/80 text-foreground transition-all duration-400 group-hover:bg-brand group-hover:text-brand-foreground group-hover:shadow-[0_0_20px_rgba(var(--brand-rgb),0.3)]">
                        <Icon className="size-5" aria-hidden="true" />
                      </span>
                      <span className="rounded-full border border-border/40 bg-background/60 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                        {badge}
                      </span>
                    </div>
                    <h3 className="mb-2.5 text-lg font-bold tracking-tight">{title}</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ── Customer portal spotlight ────────────────────────────────── */}
        <section className="py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
              <div>
                <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-brand-text">
                  Customer experience
                </p>
                <h2 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">
                  Give customers a better way to stay involved
                </h2>
                <p className="mt-5 text-pretty leading-relaxed text-muted-foreground">
                  Send customers a link. They can approve quotes, follow job progress and access all
                  their documents — without creating an account or installing an app.
                </p>

                <ul className="mt-8 space-y-4">
                  {[
                    { icon: CheckCircle2, text: 'Approve or decline quotes from their phone' },
                    { icon: CheckCircle2, text: 'See live job status as work progresses' },
                    { icon: CheckCircle2, text: 'Access invoices and past service history' },
                    { icon: CheckCircle2, text: 'No account to create, no app to install' },
                    { icon: CheckCircle2, text: 'Works on any device, from any browser' },
                  ].map(({ icon: Icon, text }) => (
                    <li key={text} className="flex items-start gap-3">
                      <Icon className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
                      <span className="text-sm text-muted-foreground">{text}</span>
                    </li>
                  ))}
                </ul>

                <Button
                  asChild
                  className="mt-10 rounded-full bg-brand px-7 text-brand-foreground shadow-lg shadow-brand/20 hover:shadow-brand/40 hover:-translate-y-0.5 transition-all duration-300"
                >
                  <Link href="/auth/sign-up">
                    Start free trial
                    <ArrowRight className="ml-2 size-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>

              <div className="relative">
                <div
                  aria-hidden="true"
                  className="absolute -inset-6 -z-10 rounded-3xl bg-brand/10 blur-3xl opacity-50"
                />
                <div className="overflow-hidden rounded-2xl border border-border/60 bg-card/40 p-4 shadow-2xl">
                  <div className="rounded-xl bg-background/60 p-6">
                    <div className="mb-6 flex items-center gap-3">
                      <div className="size-10 rounded-full bg-secondary" />
                      <div>
                        <p className="text-sm font-semibold">Sarah Jenkins</p>
                        <p className="text-xs text-muted-foreground">2018 Toyota Camry · Silver</p>
                      </div>
                      <div className="flex flex-col items-end">
                        <span className="mb-1 rounded-full bg-warning/10 px-2.5 py-1 text-xs font-medium text-warning">
                          Awaiting approval
                        </span>
                        {/* Hidden while demo UI is disabled
                        <span className="text-[10px] text-muted-foreground uppercase tracking-widest">
                          Demo Data
                        </span>
                        */}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="rounded-xl border border-border/40 bg-card/60 p-4">
                        <p className="mb-1 text-sm font-semibold">Quote #GM2847</p>
                        <p className="text-xs text-muted-foreground">
                          Full brake service — front and rear pads, rotors resurfaced
                        </p>
                        <div className="mt-3 flex items-center justify-between">
                          <span className="text-lg font-bold">$485.00</span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              className="rounded-lg bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive-text border border-destructive/20"
                            >
                              Decline
                            </button>
                            <button
                              type="button"
                              className="rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-brand-foreground"
                            >
                              Approve
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl border border-border/40 bg-card/60 p-4">
                        <p className="mb-2 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                          Job status
                        </p>
                        <div className="flex items-center gap-2">
                          <div className="size-2 rounded-full bg-warning" />
                          <p className="text-sm font-medium">Waiting for your approval</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Messaging ───────────────────────────────────────────────── */}
        <section className="border-y border-border/40 bg-card/20 py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
              <div className="order-2 lg:order-1">
                <div className="grid gap-4 sm:grid-cols-3">
                  {[
                    {
                      icon: MessageSquare,
                      label: 'SMS',
                      detail: '10¢ per message. Job updates and reminders.',
                      color: 'text-info',
                    },
                    {
                      icon: MessageSquare,
                      label: 'WhatsApp',
                      detail: 'Reach customers where they are.',
                      color: 'text-success',
                    },
                    {
                      icon: MessageSquare,
                      label: 'Telegram',
                      detail: 'For customers who prefer Telegram.',
                      color: 'text-info',
                    },
                  ].map(({ icon: Icon, label, detail, color }) => (
                    <div
                      key={label}
                      className="rounded-xl border border-border/40 bg-card/60 p-5 text-center"
                    >
                      <div className="mb-3 inline-flex size-10 items-center justify-center rounded-xl bg-secondary/80">
                        <Icon className={`size-5 ${color}`} aria-hidden="true" />
                      </div>
                      <p className="mb-1 font-semibold">{label}</p>
                      <p className="text-xs leading-relaxed text-muted-foreground">{detail}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-6 rounded-xl border border-border/40 bg-card/40 p-5">
                  <div className="flex items-center gap-3 mb-4">
                    <Bell className="size-5 text-brand-text" />
                    <p className="font-semibold text-sm">Automated service reminders</p>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Set reminders that send themselves when a service interval is coming up. Bring
                    vehicles back without the manual follow-up.
                  </p>
                </div>
              </div>

              <div className="order-1 lg:order-2">
                <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-brand-text">
                  Keep customers informed
                </p>
                <h2 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">
                  Reach customers through the channel they actually use
                </h2>
                <p className="mt-5 text-pretty leading-relaxed text-muted-foreground">
                  Send job updates, appointment confirmations, invoice links and service reminders
                  through SMS, WhatsApp or Telegram — all from inside WRMS.
                </p>
                <p className="mt-4 text-sm text-muted-foreground">
                  SMS is billed at 10¢ per message. WhatsApp and Telegram notifications are included
                  with your plan.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── Reports and insights ────────────────────────────────────── */}
        <section className="py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
              <div>
                <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-brand-text">
                  For workshop owners
                </p>
                <h2 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">
                  Know how your workshop is actually performing
                </h2>
                <p className="mt-5 text-pretty leading-relaxed text-muted-foreground">
                  Revenue by period, job profitability, technician efficiency, stock turnover — the
                  numbers that tell you whether to hire, whether to buy, and where the money is
                  going.
                </p>

                <div className="mt-8 space-y-3">
                  {[
                    'Revenue and job volume by day, week, month',
                    'Profitability per job and per technician',
                    'Parts and stock turnover',
                    'Outstanding invoices and payment status',
                    'Audit log for every change made in the system',
                  ].map((item) => (
                    <div key={item} className="flex items-center gap-3">
                      <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
                      <span className="text-sm text-muted-foreground">{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 relative">
                {/* Demo Data Label */}
                <div className="absolute -top-3 -right-2 z-10">
                  <span className="rounded bg-muted/50 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
                    Example Metrics
                  </span>
                </div>
                {[
                  {
                    label: 'Revenue this month',
                    value: '$82,450',
                    change: '+14% vs last month',
                    positive: true,
                    icon: TrendingUp,
                  },
                  {
                    label: 'Jobs completed',
                    value: '284',
                    change: '+8 from last week',
                    positive: true,
                    icon: ClipboardList,
                  },
                  {
                    label: 'Average job value',
                    value: '$290',
                    change: 'Up from $265',
                    positive: true,
                    icon: Receipt,
                  },
                  {
                    label: 'Parts in stock',
                    value: '1,240',
                    change: '8 items low',
                    positive: false,
                    icon: Package,
                  },
                ].map(({ label, value, change, positive, icon: Icon }) => (
                  <div key={label} className="rounded-xl border border-border/40 bg-card/60 p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <p className="text-xs font-medium text-muted-foreground">{label}</p>
                      <Icon className="size-4 text-muted-foreground/60" aria-hidden="true" />
                    </div>
                    <p className="text-2xl font-bold">{value}</p>
                    <p
                      className={`mt-1 text-xs font-medium ${positive ? 'text-success' : 'text-warning'}`}
                    >
                      {change}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ── Hosting / data control ──────────────────────────────────── */}
        <section
          id="hosting"
          className="scroll-mt-20 border-y border-border/40 bg-card/20 py-20 sm:py-28"
          aria-labelledby="hosting-heading"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-brand-text">
                Your data, your choice
              </p>
              <h2
                id="hosting-heading"
                className="text-balance text-3xl font-bold tracking-tight sm:text-4xl"
              >
                Managed cloud or fully self-hosted — your call
              </h2>
              <p className="mt-5 text-pretty text-muted-foreground">
                Most workshops run on our managed cloud. Some prefer to keep their database on their
                own infrastructure. WRMS supports both, and the application is identical either way.
              </p>
            </div>

            <div className="mt-14 grid gap-6 sm:grid-cols-2">
              <div className="rounded-2xl border border-brand/20 bg-brand/5 p-8">
                <div className="mb-5 inline-flex size-12 items-center justify-center rounded-xl bg-brand/10">
                  <Globe className="size-6 text-brand-text" aria-hidden="true" />
                </div>
                <h3 className="mb-3 text-xl font-bold">Managed cloud</h3>
                <p className="mb-6 leading-relaxed text-muted-foreground">
                  WRMS hosts and maintains everything. Backups, updates and security are handled for
                  you. Get started today without touching a server.
                </p>
                <ul className="space-y-2.5">
                  {[
                    'Set up in minutes, no infrastructure needed',
                    'Automatic backups and updates',
                    'Encrypted in transit and at rest',
                    'Available at wrmspro.com.au',
                  ].map((item) => (
                    <li
                      key={item}
                      className="flex items-center gap-2.5 text-sm text-muted-foreground"
                    >
                      <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-border/40 bg-card/40 p-8">
                <div className="mb-5 inline-flex size-12 items-center justify-center rounded-xl bg-secondary/80">
                  <Server className="size-6 text-muted-foreground" aria-hidden="true" />
                </div>
                <h3 className="mb-3 text-xl font-bold">Self-hosted</h3>
                <p className="mb-6 leading-relaxed text-muted-foreground">
                  Run WRMS on your own infrastructure. The database stays in your building, under
                  your control. Full-featured — nothing is removed.
                </p>
                <ul className="space-y-2.5">
                  {[
                    'Deploy with Docker on your own server',
                    'Database stays entirely on your hardware',
                    'Full feature set — no plan restrictions',
                    'White-label your own platform name',
                  ].map((item) => (
                    <li
                      key={item}
                      className="flex items-center gap-2.5 text-sm text-muted-foreground"
                    >
                      <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ── Suppliers and inventory depth ───────────────────────────── */}
        <section className="py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
              <div>
                <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-brand-text">
                  Parts and procurement
                </p>
                <h2 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">
                  Know what you have before the job needs it
                </h2>
                <p className="mt-5 text-pretty leading-relaxed text-muted-foreground">
                  Parts connect to the work order the moment they are consumed. Stock adjusts
                  automatically. Supplier orders and purchase orders keep your shelves where they
                  need to be.
                </p>

                <ul className="mt-8 space-y-4">
                  {[
                    { icon: Package, text: 'Stock levels that move with the job sheet' },
                    { icon: Truck, text: 'Supplier management and purchase orders' },
                    { icon: CheckCircle2, text: 'Low-stock visibility before the job stalls' },
                    { icon: BarChart3, text: 'Parts and stock reports for ordering decisions' },
                  ].map(({ icon: Icon, text }) => (
                    <li key={text} className="flex items-start gap-3">
                      <div className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary/80">
                        <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                      </div>
                      <span className="text-sm leading-relaxed text-muted-foreground pt-1">
                        {text}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-border/40 bg-card/40 p-6">
                <p className="mb-4 text-sm font-semibold text-muted-foreground">
                  Inventory — current stock
                </p>
                <div className="space-y-3">
                  {[
                    {
                      part: 'Oil Filter — OEM HF204',
                      sku: 'OIL-HF204',
                      qty: 24,
                      status: 'In stock',
                      ok: true,
                    },
                    {
                      part: 'Brake Pads Front — Bosch BP1433',
                      sku: 'BRK-1433',
                      qty: 3,
                      status: 'Low stock',
                      ok: false,
                    },
                    {
                      part: 'Air Filter — K&N HA-2516',
                      sku: 'AIR-2516',
                      qty: 12,
                      status: 'In stock',
                      ok: true,
                    },
                    {
                      part: 'Spark Plug — NGK ILFR6A',
                      sku: 'SPK-6A',
                      qty: 0,
                      status: 'Out of stock',
                      ok: false,
                    },
                    {
                      part: 'Timing Belt — Gates T268',
                      sku: 'TIM-T268',
                      qty: 7,
                      status: 'In stock',
                      ok: true,
                    },
                  ].map(({ part, sku, qty, status, ok }) => (
                    <div
                      key={sku}
                      className="flex items-center justify-between rounded-lg border border-border/30 bg-background/40 px-4 py-3"
                    >
                      <div>
                        <p className="text-sm font-medium">{part}</p>
                        <p className="text-xs text-muted-foreground">{sku}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-bold">{qty}</span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${ok ? 'bg-success/10 text-success' : qty === 0 ? 'bg-destructive/10 text-destructive-text' : 'bg-warning/10 text-warning'}`}
                        >
                          {status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Pricing preview ─────────────────────────────────────────── */}
        <section className="border-t border-border/40 bg-card/20 py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-brand-text">
                Pricing
              </p>
              <h2 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">
                Straightforward pricing for every size of workshop
              </h2>
              <p className="mt-5 text-pretty text-muted-foreground">
                Every plan includes a 14-day free trial. Full access. Cancel anytime.
              </p>
            </div>

            <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  name: PLAN_PRICING.starter.name,
                  price: `$${PLAN_PRICING.starter.monthly}`,
                  annual: `$${PLAN_PRICING.starter.annualMonthly}`,
                  users: '1 user',
                  desc: 'Independent mechanics and sole traders',
                  highlight: false,
                },
                {
                  name: PLAN_PRICING.small.name,
                  price: `$${PLAN_PRICING.small.monthly}`,
                  annual: `$${PLAN_PRICING.small.annualMonthly}`,
                  users: '3 users',
                  desc: 'Small garages with a few bays',
                  highlight: false,
                },
                {
                  name: PLAN_PRICING.team.name,
                  price: `$${PLAN_PRICING.team.monthly}`,
                  annual: `$${PLAN_PRICING.team.annualMonthly}`,
                  users: '6 users',
                  desc: 'Established workshops with a team',
                  highlight: true,
                },
                {
                  name: PLAN_PRICING.large.name,
                  price: `$${PLAN_PRICING.large.monthly}`,
                  annual: `$${PLAN_PRICING.large.annualMonthly}`,
                  users: '15 users',
                  desc: 'High-volume service centres',
                  highlight: false,
                },
              ].map(({ name, price, annual, users, desc, highlight }) => (
                <div
                  key={name}
                  className={`relative rounded-2xl border p-7 ${
                    highlight
                      ? 'border-brand/40 bg-brand/8 shadow-xl shadow-brand/10 ring-1 ring-brand/20'
                      : 'border-border/40 bg-card/40'
                  }`}
                >
                  {highlight && (
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-brand px-3 py-1 text-xs font-semibold text-brand-foreground">
                        <Star className="size-3" aria-hidden="true" /> Most popular
                      </span>
                    </div>
                  )}
                  <p className="font-bold text-lg">{name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{desc}</p>
                  <div className="mt-5 mb-1">
                    <span className="text-4xl font-extrabold">{showAnnual ? annual : price}</span>
                    <span className="text-muted-foreground text-sm">/mo</span>
                  </div>
                  <p className="text-xs text-muted-foreground mb-4">
                    {showAnnual
                      ? `Billed annually · ${price}/mo monthly`
                      : 'Billed monthly · cancel anytime'}
                  </p>
                  <p className="text-sm font-medium text-muted-foreground mb-6">{users} included</p>
                  <Button
                    asChild
                    variant={highlight ? 'default' : 'outline'}
                    className={`w-full rounded-xl ${highlight ? 'bg-brand text-brand-foreground shadow-lg shadow-brand/20' : ''}`}
                  >
                    <Link href="/auth/sign-up">Start free trial</Link>
                  </Button>
                </div>
              ))}
            </div>

            <p className="mt-8 text-center text-sm text-muted-foreground">
              +$15/month per additional user · 10¢ per SMS
              {showAnnual ? ' · Save 20% with annual billing' : ''}
            </p>

            <div className="mt-6 text-center">
              <Link
                href="/pricing"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-text hover:text-brand transition-colors"
              >
                See full pricing details
                <ArrowUpRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* ── FAQ ─────────────────────────────────────────────────────── */}
        <section className="py-20 sm:py-28" aria-labelledby="faq-heading">
          <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
            <h2
              id="faq-heading"
              className="mb-12 text-balance text-center text-3xl font-bold tracking-tight sm:text-4xl"
            >
              Questions worth asking first
            </h2>
            <dl className="space-y-4">
              {FAQS.map(({ q, a }) => (
                <div
                  key={q}
                  className="group rounded-2xl border border-border/40 bg-card/40 p-7 transition-all duration-300 hover:bg-card/70 hover:border-border/60"
                >
                  <dt className="mb-3 font-bold text-foreground group-hover:text-brand-text transition-colors">
                    {q}
                  </dt>
                  <dd className="text-sm leading-relaxed text-muted-foreground">{a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* ── Final CTA ───────────────────────────────────────────────── */}
        <section className="border-t border-border/40 py-20 sm:py-28" aria-labelledby="cta-heading">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
            <div className="relative overflow-hidden rounded-[2.5rem] border border-brand/20 bg-card px-8 py-20 text-center shadow-2xl shadow-brand/10 sm:px-16">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-15 bg-gradient-to-br from-brand/40 via-transparent to-transparent"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/40 to-transparent"
              />

              <div className="relative z-10">
                <h2
                  id="cta-heading"
                  className="text-balance text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl"
                >
                  Ready to run your workshop with precision?
                </h2>
                <p className="mx-auto mt-6 max-w-2xl text-pretty text-muted-foreground sm:text-xl">
                  Set up your workshop, import your customers and raise your first job today. 14-day
                  free trial with full access.
                </p>
                <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
                  <Button
                    asChild
                    size="lg"
                    className="h-14 rounded-full bg-brand px-10 text-lg font-bold text-brand-foreground shadow-xl shadow-brand/20 hover:shadow-brand/40 hover:scale-105 transition-all duration-300"
                  >
                    <Link href="/auth/sign-up">
                      Start free trial
                      <ArrowRight className="ml-2 size-5" aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="lg"
                    className="h-14 rounded-full px-10 text-base border-border/60 hover:bg-card/60"
                  >
                    <Link href={secondaryCta.href}>{secondaryCta.label}</Link>
                  </Button>
                </div>
                <p className="mt-5 text-sm text-muted-foreground">
                  14-day free trial · Full access · Cancel anytime
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── Footer ──────────────────────────────────────────────────── */}
      </main>
      <footer className="border-t border-border/40 py-16" aria-labelledby="footer-heading">
        <h2 id="footer-heading" className="sr-only">
          Footer
        </h2>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 gap-8 md:grid-cols-5">
            <div className="col-span-2 md:col-span-1">
              <AuthLogo alt="WRMS Pro" />
              <p className="mt-5 max-w-xs text-pretty text-sm leading-relaxed text-muted-foreground">
                Workshop management software for automotive service businesses in Australia.
              </p>
              <div className="mt-6 flex items-center gap-6 text-muted-foreground">
                <Link
                  href="#"
                  aria-label="Facebook"
                  className="hover:text-foreground transition-colors"
                >
                  <svg className="size-[22px] fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.469h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.469h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                  </svg>
                </Link>
                <Link
                  href="#"
                  aria-label="Instagram"
                  className="hover:text-foreground transition-colors"
                >
                  <svg className="size-[22px] fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fillRule="evenodd"
                      clipRule="evenodd"
                      d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"
                    />
                  </svg>
                </Link>
                <Link
                  href="#"
                  aria-label="X (Twitter)"
                  className="hover:text-foreground transition-colors"
                >
                  <svg className="size-[20px] fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
                  </svg>
                </Link>
                <Link
                  href="#"
                  aria-label="YouTube"
                  className="hover:text-foreground transition-colors"
                >
                  <svg className="size-[22px] fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
                  </svg>
                </Link>
                <Link
                  href="#"
                  aria-label="LinkedIn"
                  className="hover:text-foreground transition-colors"
                >
                  <svg className="size-[22px] fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                  </svg>
                </Link>
              </div>
              <p className="mt-6 text-xs text-muted-foreground">Managed cloud · Self-hosted</p>
            </div>

            {FOOTER_SECTIONS.map(({ heading, links }) => (
              <div key={heading}>
                <h3 className="mb-4 text-sm font-semibold">{heading}</h3>
                <ul className="space-y-3 text-sm text-muted-foreground">
                  {links.map(({ label, href }) => (
                    <li key={label}>
                      <Link href={href} className={FOCUS_LINK}>
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-14 flex flex-col items-center justify-between gap-4 border-t border-border/40 pt-8 sm:flex-row">
            <p className="text-sm text-muted-foreground">
              © {new Date().getFullYear()} {SITE_CONTACT.companyName}. All rights reserved.
            </p>
            <p className="text-center text-xs text-muted-foreground sm:text-right">
              {SITE_CONTACT.address.singleLine}
              <br />
              <a href={SITE_CONTACT.phoneHref} className={FOCUS_LINK}>
                {SITE_CONTACT.phone}
              </a>
              {' · '}
              <a href={`mailto:${SITE_CONTACT.email}`} className={FOCUS_LINK}>
                {SITE_CONTACT.email}
              </a>
            </p>
          </div>
        </div>
      </footer>
    </div>
  )
}
