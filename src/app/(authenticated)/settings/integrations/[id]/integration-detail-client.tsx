'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { ArrowLeft, BookOpen, ExternalLink, Loader2, Unplug, Zap } from 'lucide-react'
import {
  disconnectIntegration,
  getIntegrationLogs,
  saveIntegrationSettings,
  testIntegrationConnection,
} from '@/features/integrations/Actions/integrationActions'
import type { ConnectionLogEntry } from '@/features/integrations/Lib/connections'
import type { Integration } from '@/features/integrations/Lib/integrationCatalog'

export function IntegrationDetailClient({
  integration,
  initialSettings,
  ownedKeys,
  hasOAuth = false,
  initialLogs = [],
  initialLogsCursor = null,
}: {
  integration: Integration
  initialSettings: Record<string, string>
  ownedKeys: string[]
  hasOAuth?: boolean
  initialLogs?: ConnectionLogEntry[]
  initialLogsCursor?: string | null
}) {
  const router = useRouter()
  const [settings, setSettings] = useState<Record<string, string>>(initialSettings)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
  const [logs, setLogs] = useState<ConnectionLogEntry[]>(initialLogs)
  const [logsCursor, setLogsCursor] = useState<string | null>(initialLogsCursor)
  const [loadingLogs, setLoadingLogs] = useState(false)

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await saveIntegrationSettings({ id: integration.id, settings })
      if (res.success) {
        toast.success(`${integration.name} settings saved successfully.`)
        router.refresh()
      } else {
        toast.error(res.error || 'Failed to save settings.')
      }
    } catch (err) {
      toast.error((err as Error).message || 'Failed to save settings.')
    } finally {
      setSaving(false)
    }
  }

  const handleTest = async () => {
    setTesting(true)
    try {
      const res = await testIntegrationConnection({ id: integration.id })
      if (res.success) {
        toast.success(`Connection verified! ${integration.name} accepted credentials.`)
      } else {
        toast.error(res.error || 'Connection check failed.')
      }
    } catch (err) {
      toast.error((err as Error).message || 'Connection check failed.')
    } finally {
      setTesting(false)
    }
  }

  const handleDisconnect = async () => {
    if (!confirm(`Are you sure you want to disconnect ${integration.name}?`)) return
    setDisconnecting(true)
    try {
      const res = await disconnectIntegration({ id: integration.id })
      if (res.success) {
        toast.success(`${integration.name} disconnected.`)
        router.push('/settings/integrations')
      } else {
        toast.error(res.error || 'Failed to disconnect.')
      }
    } catch (err) {
      toast.error((err as Error).message || 'Failed to disconnect.')
    } finally {
      setDisconnecting(false)
    }
  }

  const handleLoadMoreLogs = async () => {
    if (!logsCursor) return
    setLoadingLogs(true)
    try {
      const res = await getIntegrationLogs({ id: integration.id, cursor: logsCursor })
      if (res.success && res.data) {
        const page = res.data
        setLogs((prev) => [...prev, ...page.items])
        setLogsCursor(page.nextCursor)
      }
    } finally {
      setLoadingLogs(false)
    }
  }

  const formatKeyLabel = (key: string) => {
    const parts = key.split('.')
    const last = parts[parts.length - 1]
    return last.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase())
  }

  const isPasswordKey = (key: string) => {
    const k = key.toLowerCase()
    return (
      k.includes('secret') || k.includes('token') || k.includes('password') || k.includes('key')
    )
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center gap-4">
        <Button asChild variant="ghost" size="sm">
          <Link href="/settings/integrations">
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            All Integrations
          </Link>
        </Button>
      </div>

      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-bold tracking-tight">{integration.name}</h2>
            <Badge
              variant={integration.status === 'connected' ? 'default' : 'secondary'}
              className="capitalize"
            >
              {integration.status}
            </Badge>
            {integration.docsHref && (
              <Link
                href={integration.docsHref}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-text hover:underline"
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden />
                Read more
              </Link>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{integration.description}</p>
        </div>
        {hasOAuth && (
          <Button asChild variant="outline" size="sm">
            <a href={`/api/integrations/${encodeURIComponent(integration.id)}/oauth/start`}>
              <ExternalLink className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              Connect with OAuth
            </a>
          </Button>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Configuration & Credentials</CardTitle>
          <CardDescription>
            Enter your API credentials to connect {integration.name} with your workshop.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            {ownedKeys.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                This integration is configured automatically or via an external OAuth flow.
              </p>
            ) : (
              ownedKeys.map((key) => (
                <div key={key} className="space-y-1.5">
                  <Label htmlFor={key} className="text-sm font-medium">
                    {formatKeyLabel(key)}
                  </Label>
                  <Input
                    id={key}
                    type={isPasswordKey(key) ? 'password' : 'text'}
                    value={settings[key] || ''}
                    onChange={(e) => setSettings((prev) => ({ ...prev, [key]: e.target.value }))}
                    placeholder={`Enter ${formatKeyLabel(key).toLowerCase()}...`}
                    autoComplete="off"
                  />
                  <p className="text-xs text-muted-foreground font-mono">{key}</p>
                </div>
              ))
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t">
              <div className="flex gap-2">
                {integration.canTest && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleTest}
                    disabled={testing || saving || disconnecting}
                  >
                    {testing ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Zap className="mr-2 h-4 w-4" />
                    )}
                    Test Connection
                  </Button>
                )}
                {integration.canDisconnect && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={handleDisconnect}
                    disabled={disconnecting || testing || saving}
                    className="text-destructive hover:bg-destructive/10"
                  >
                    {disconnecting ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Unplug className="mr-2 h-4 w-4" />
                    )}
                    Disconnect
                  </Button>
                )}
              </div>

              {ownedKeys.length > 0 && (
                <Button type="submit" disabled={saving || testing || disconnecting}>
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Save Settings
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Activity Log</CardTitle>
          <CardDescription>
            Recent connection events, token refreshes, and sync activity (30-day history).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {logs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No integration activity recorded yet.</p>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y rounded-md border">
              {logs.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start justify-between gap-3 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-mono uppercase text-[10px] mr-2 px-1.5 py-0.5 rounded bg-muted">
                      {entry.level}
                    </span>
                    <span>{entry.message}</span>
                  </div>
                  <span className="shrink-0 text-muted-foreground font-mono">
                    {new Date(entry.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
          {logsCursor && (
            <div className="mt-3 flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleLoadMoreLogs}
                disabled={loadingLogs}
              >
                {loadingLogs && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Load older logs
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
