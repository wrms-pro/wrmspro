'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  Plug,
  PlugZap,
  Search,
  Unplug,
  Webhook,
} from 'lucide-react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { testOrgEmailConnection } from '@/features/email/Actions/emailSettingsActions'
import {
  disconnectIntegration,
  testIntegrationConnection,
} from '@/features/integrations/Actions/integrationActions'
import { IntegrationLogo } from '@/features/integrations/Components/IntegrationLogo'
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  type Integration,
  type IntegrationCategory,
} from '@/features/integrations/Lib/integrationCatalog'
import { cn } from '@/lib/utils'
import { ReadOnlyBanner, SaveButton } from '../read-only-guard'

const PAYMENT_IDS = new Set(['stripe', 'paypal', 'vipps'])

/**
 * Settings -> Apps & API -> Integrations. Every service, split by whether it is set up.
 * Setting one up happens on its existing settings page ("Connect" and
 * "Manage" go there); this page reports, filters, tests and disconnects.
 */
export function IntegrationsSettings({ integrations }: { integrations: Integration[] }) {
  const connected = integrations.filter((i) => i.status === 'connected')
  const available = integrations.filter((i) => i.status !== 'connected')

  return (
    <div className="space-y-6">
      <ReadOnlyBanner />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Integrations</h2>
          <p className="text-sm text-muted-foreground">
            Services connected to your workshop, and the ones you can add. Each is set up once and
            then works in the background.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/settings/webhooks">
            <Webhook className="h-4 w-4" aria-hidden />
            Webhooks
          </Link>
        </Button>
      </div>

      {connected.length > 0 && (
        <Panel
          icon={PlugZap}
          title="Connected"
          subtitle="Working for your workshop now."
          count={connected.length}
        >
          <CardGrid items={connected} />
        </Panel>
      )}

      <Panel
        icon={Plug}
        title="Available"
        subtitle="Services you can add. Each one is set up once and runs in the background."
      >
        <AvailableBrowser items={available} />
      </Panel>
    </div>
  )
}

function Panel({
  icon: Icon,
  title,
  subtitle,
  count,
  children,
}: {
  icon: typeof Plug
  title: string
  subtitle: string
  count?: number
  children: React.ReactNode
}) {
  return (
    <section className="rounded-2xl border bg-card" aria-label={title}>
      <div className="flex items-center gap-3 border-b px-5 py-4">
        <span className="flex size-10 items-center justify-center rounded-xl bg-brand/10 text-brand-text">
          <Icon className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-semibold">
            {title}
            {count ? <Badge variant="secondary">{count}</Badge> : null}
          </h3>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      <div className="p-5">{children}</div>
    </section>
  )
}

function AvailableBrowser({ items }: { items: Integration[] }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<IntegrationCategory | 'all'>('all')

  const categories = CATEGORY_ORDER.filter((c) => items.some((i) => i.category === c))
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter(
      (i) =>
        (category === 'all' || i.category === category) &&
        (!q ||
          i.name.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q) ||
          i.capabilities.some((c) => c.toLowerCase().includes(q)) ||
          CATEGORY_LABELS[i.category].toLowerCase().includes(q))
    )
  }, [items, query, category])

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search apps"
          aria-label="Search apps"
          className="pl-9"
        />
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
        {(['all', ...categories] as const).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            aria-pressed={category === c}
            className={cn(
              'rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors',
              category === c
                ? 'border-brand bg-brand text-brand-foreground'
                : 'bg-background text-muted-foreground hover:text-foreground'
            )}
          >
            {c === 'all' ? 'All' : CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          No apps match that search.
        </p>
      ) : (
        <CardGrid items={shown} />
      )}
    </div>
  )
}

function CardGrid({ items }: { items: Integration[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((integration) => (
        <IntegrationCard key={integration.id} integration={integration} />
      ))}
    </ul>
  )
}

function IntegrationCard({ integration }: { integration: Integration }) {
  const router = useRouter()
  const confirm = useConfirm()
  const [busy, setBusy] = useState<'test' | 'disconnect' | null>(null)
  const isPayment = PAYMENT_IDS.has(integration.id)
  const isEmail = ['smtp', 'resend', 'postmark', 'mailgun', 'sendgrid', 'ses'].includes(
    integration.id
  )

  async function test() {
    setBusy('test')
    try {
      const result = isEmail
        ? await testOrgEmailConnection()
        : await testIntegrationConnection({ id: integration.id })
      if (!result.success) {
        toast.error(result.error ?? `${integration.name} could not be reached.`)
        return
      }
      toast.success(
        isEmail
          ? `Test email sent to ${(result.data as { sentTo?: string })?.sentTo ?? 'you'}.`
          : `${integration.name} accepted the saved credentials.`
      )
    } finally {
      setBusy(null)
    }
  }

  async function disconnect() {
    const ok = await confirm({
      title: `Disconnect ${integration.name}?`,
      description: `Its saved credentials are removed. ${
        isPayment ? 'Customers will no longer be offered it on invoices. ' : ''
      }You can connect it again at any time.`,
      confirmLabel: 'Disconnect',
      destructive: true,
    })
    if (!ok) return
    setBusy('disconnect')
    try {
      const result = await disconnectIntegration({ id: integration.id })
      if (!result.success) {
        toast.error(result.error ?? `${integration.name} could not be disconnected.`)
        return
      }
      toast.success(`${integration.name} disconnected`)
      router.refresh()
    } finally {
      setBusy(null)
    }
  }

  const { status } = integration
  return (
    <li
      className={cn(
        'flex flex-col rounded-2xl border bg-background p-5 transition-colors',
        status === 'connected' ? 'border-success/40' : 'hover:border-brand/40'
      )}
    >
      <div className="flex items-start gap-3">
        <IntegrationLogo id={integration.id} name={integration.name} />
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-semibold leading-tight">
            {integration.name}
            {status === 'connected' && (
              <CheckCircle2 className="h-4 w-4 text-success" aria-label="Connected" />
            )}
          </p>
          <p
            className="mt-1 line-clamp-3 text-sm text-muted-foreground"
            title={integration.description}
          >
            {integration.description}
          </p>
        </div>
      </div>

      {integration.capabilities.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2" aria-label={`What ${integration.name} does`}>
          {integration.capabilities.map((c) => (
            <li key={c} className="rounded-full border px-2.5 py-0.5 text-xs">
              {c}
            </li>
          ))}
        </ul>
      )}

      {integration.detail && (
        <p className="mt-3 text-xs text-muted-foreground">{integration.detail}</p>
      )}
      {status === 'needs-credentials' && integration.blockedReason && (
        <p className="mt-3 text-xs text-muted-foreground">{integration.blockedReason}</p>
      )}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-5">
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">
            {CATEGORY_LABELS[integration.category]}
          </span>
          {integration.docsHref && (
            <Link
              href={integration.docsHref}
              className="text-xs text-muted-foreground hover:text-foreground hover:underline"
            >
              Read more &rarr;
            </Link>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {status === 'connected' && (
            <SaveButton>
              {integration.canTest && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={test}
                  disabled={busy !== null}
                >
                  {busy === 'test' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                  {isPayment ? 'Test' : isEmail ? 'Send test' : 'Check connection'}
                </Button>
              )}
              {integration.canDisconnect && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={disconnect}
                  disabled={busy !== null}
                >
                  {busy === 'disconnect' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  ) : (
                    <Unplug className="h-4 w-4" aria-hidden />
                  )}
                  Disconnect
                </Button>
              )}
            </SaveButton>
          )}
          <CardAction integration={integration} />
        </div>
      </div>
    </li>
  )
}

function CardAction({ integration }: { integration: Integration }) {
  const link = (href: string, label: string) => (
    <Link
      href={href}
      className="inline-flex items-center gap-1 text-sm font-semibold text-brand-text hover:underline"
    >
      {label}
      <ArrowRight className="h-4 w-4" aria-hidden />
    </Link>
  )
  switch (integration.status) {
    case 'connected':
      return integration.manageHref ? link(integration.manageHref, 'Manage') : null
    case 'available':
      return integration.manageHref ? link(integration.manageHref, 'Connect') : null
    case 'locked':
      return link('/settings/subscription', 'Upgrade')
    case 'built-in':
      return <Badge variant="secondary">Built in</Badge>
    case 'needs-credentials':
      return <Badge variant="outline">Coming soon</Badge>
  }
}
