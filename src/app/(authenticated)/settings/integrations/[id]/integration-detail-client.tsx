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
import { ArrowLeft, CheckCircle2, Loader2, Plug, Unplug, Zap } from 'lucide-react'
import {
  saveIntegrationSettings,
  testIntegrationConnection,
  disconnectIntegration,
} from '@/features/integrations/Actions/integrationActions'
import type { Integration } from '@/features/integrations/Lib/integrationCatalog'

export function IntegrationDetailClient({
  integration,
  initialSettings,
  ownedKeys,
}: {
  integration: Integration
  initialSettings: Record<string, string>
  ownedKeys: string[]
}) {
  const router = useRouter()
  const [settings, setSettings] = useState<Record<string, string>>(initialSettings)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)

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

  const formatKeyLabel = (key: string) => {
    const parts = key.split('.')
    const last = parts[parts.length - 1]
    return last.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase())
  }

  const isPasswordKey = (key: string) => {
    const k = key.toLowerCase()
    return k.includes('secret') || k.includes('token') || k.includes('password') || k.includes('key')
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
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-bold tracking-tight">{integration.name}</h2>
            <Badge
              variant={integration.status === 'connected' ? 'default' : 'secondary'}
              className="capitalize"
            >
              {integration.status}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{integration.description}</p>
        </div>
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
    </div>
  )
}
