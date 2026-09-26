'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CheckCircle2, Loader2, Plug, PlugZap, Unplug } from 'lucide-react'
import { toast } from 'sonner'
import { AppCard } from '@/components/app-card'
import { useConfirm } from '@/components/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { testOrgEmailConnection } from '@/features/email/Actions/emailSettingsActions'
import {
  disconnectIntegration,
  testPaymentConnection,
} from '@/features/integrations/Actions/integrationActions'
import {
  CATEGORY_LABELS,
  type Integration,
  type IntegrationCategory,
} from '@/features/integrations/Lib/integrationCatalog'
import { ReadOnlyBanner, SaveButton } from '../read-only-guard'

const PAYMENT_IDS = new Set(['stripe', 'paypal', 'vipps'])

/**
 * Settings -> Integrations. Every service, split by whether it is set up.
 * Setting one up happens on its existing settings page ("Connect" and
 * "Manage" go there); this page only reports, tests and disconnects.
 */
export function IntegrationsSettings({ integrations }: { integrations: Integration[] }) {
  const connected = integrations.filter((i) => i.status === 'connected')
  const available = integrations.filter((i) => i.status !== 'connected')

  return (
    <div className="space-y-6">
      <ReadOnlyBanner />
      <div>
        <h2 className="text-lg font-semibold">Integrations</h2>
        <p className="text-sm text-muted-foreground">
          Services connected to your workshop, and the ones you can add. Each is set up on its own
          settings page.
        </p>
      </div>

      <AppCard icon={PlugZap} title="Connected" badge={connected.length || undefined} contentClassName="p-0">
        {connected.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted-foreground">
            Nothing is connected yet. Pick a service below to set it up.
          </p>
        ) : (
          <Grouped items={connected} />
        )}
      </AppCard>

      <AppCard icon={Plug} title="Available" contentClassName="p-0">
        <Grouped items={available} />
      </AppCard>
    </div>
  )
}

function Grouped({ items }: { items: Integration[] }) {
  const categories = [...new Set(items.map((i) => i.category))] as IntegrationCategory[]
  return (
    <div className="divide-y">
      {categories.map((category) => (
        <section key={category} aria-label={CATEGORY_LABELS[category]}>
          <h3 className="bg-muted/30 px-5 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {CATEGORY_LABELS[category]}
          </h3>
          <ul className="divide-y">
            {items
              .filter((i) => i.category === category)
              .map((integration) => (
                <IntegrationRow key={integration.id} integration={integration} />
              ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

const STATUS_BADGE: Record<Integration['status'], { label: string; variant: 'default' | 'secondary' | 'outline' }> = {
  connected: { label: 'Connected', variant: 'default' },
  available: { label: 'Available', variant: 'outline' },
  'built-in': { label: 'Built in', variant: 'secondary' },
  'needs-credentials': { label: 'Needs developer credentials', variant: 'outline' },
  locked: { label: 'Not on your plan', variant: 'outline' },
}

function IntegrationRow({ integration }: { integration: Integration }) {
  const router = useRouter()
  const confirm = useConfirm()
  const [busy, setBusy] = useState<'test' | 'disconnect' | null>(null)
  const badge = STATUS_BADGE[integration.status]

  async function test() {
    setBusy('test')
    try {
      const result = PAYMENT_IDS.has(integration.id)
        ? await testPaymentConnection({ id: integration.id })
        : await testOrgEmailConnection()
      if (!result.success) {
        toast.error(result.error ?? `${integration.name} could not be reached.`)
        return
      }
      toast.success(
        PAYMENT_IDS.has(integration.id)
          ? `${integration.name} accepted the saved credentials.`
          : `Test email sent to ${(result.data as { sentTo?: string })?.sentTo ?? 'you'}.`
      )
    } finally {
      setBusy(null)
    }
  }

  async function disconnect() {
    const ok = await confirm({
      title: `Disconnect ${integration.name}?`,
      description: `Its saved credentials are removed. ${
        PAYMENT_IDS.has(integration.id) ? 'Customers will no longer be offered it on invoices. ' : ''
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

  return (
    <li className="flex flex-col gap-3 px-5 py-3 xl:flex-row xl:items-center">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {integration.status === 'connected' && <CheckCircle2 className="h-4 w-4 text-success" aria-hidden />}
          {integration.name}
          <Badge variant={badge.variant}>{badge.label}</Badge>
        </p>
        <p className="text-xs text-muted-foreground">{integration.description}</p>
        {integration.detail && <p className="text-xs text-muted-foreground">{integration.detail}</p>}
        {integration.blockedReason && (
          <p className="mt-1 text-xs text-muted-foreground">{integration.blockedReason}</p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {integration.status === 'locked' && (
          <Button asChild variant="outline" size="sm">
            <Link href="/settings/subscription">See plans</Link>
          </Button>
        )}
        {integration.manageHref && (integration.status === 'connected' || integration.status === 'available') && (
          <Button asChild variant="outline" size="sm">
            <Link href={integration.manageHref}>{integration.status === 'connected' ? 'Manage' : 'Connect'}</Link>
          </Button>
        )}
        <SaveButton>
          {integration.canTest && (
            <Button type="button" variant="outline" size="sm" onClick={test} disabled={busy !== null}>
              {busy === 'test' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {PAYMENT_IDS.has(integration.id) ? 'Test connection' : 'Send test email'}
            </Button>
          )}
          {integration.canDisconnect && (
            <Button type="button" variant="outline" size="sm" onClick={disconnect} disabled={busy !== null}>
              {busy === 'disconnect' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Unplug className="h-4 w-4" aria-hidden />}
              Disconnect
            </Button>
          )}
        </SaveButton>
      </div>
    </li>
  )
}
