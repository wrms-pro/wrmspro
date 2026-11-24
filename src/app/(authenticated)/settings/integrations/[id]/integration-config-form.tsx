'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, CheckCircle2, ExternalLink, Loader2, PlugZap, Save, Unplug } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  disconnectIntegration,
  saveIntegrationSettings,
  testIntegrationConnection,
} from '@/features/integrations/Actions/integrationActions'
import { IntegrationLogo } from '@/features/integrations/Components/IntegrationLogo'
import type { Integration } from '@/features/integrations/Lib/integrationCatalog'

interface Props {
  integration: Integration
  initialSettings: Record<string, string>
}

export function IntegrationConfigForm({ integration, initialSettings }: Props) {
  const router = useRouter()
  const [values, setValues] = useState<Record<string, string>>(initialSettings)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)

  const handleChange = (key: string, val: string) => {
    setValues((prev) => ({ ...prev, [key]: val }))
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await saveIntegrationSettings({
        id: integration.id,
        settings: values,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to save configuration.')
        return
      }
      toast.success(`${integration.name} configuration saved.`)
      router.refresh()
    } finally {
      setSaving(false)
    }
  }

  const handleTest = async () => {
    setTesting(true)
    try {
      const res = await testIntegrationConnection({ id: integration.id })
      if (!res.success) {
        toast.error(res.error || `${integration.name} connection test failed.`)
        return
      }
      toast.success(`${integration.name} accepted credentials and is working properly.`)
    } finally {
      setTesting(false)
    }
  }

  const handleDisconnect = async () => {
    setDisconnecting(true)
    try {
      const res = await disconnectIntegration({ id: integration.id })
      if (!res.success) {
        toast.error(res.error || `Failed to disconnect ${integration.name}.`)
        return
      }
      toast.success(`${integration.name} disconnected.`)
      router.push('/settings/integrations')
    } finally {
      setDisconnecting(false)
    }
  }

  const isConnected = integration.status === 'connected'

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link href="/settings/integrations">
            <ArrowLeft className="mr-1 h-4 w-4" />
            Back to Integrations
          </Link>
        </Button>
      </div>

      <div className="rounded-2xl border bg-card p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-6">
          <div className="flex items-center gap-4">
            <IntegrationLogo id={integration.id} name={integration.name} className="size-14" />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight">{integration.name}</h1>
                {isConnected ? (
                  <Badge variant="default" className="bg-success text-success-foreground">
                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                    Connected
                  </Badge>
                ) : (
                  <Badge variant="outline">Setup Required</Badge>
                )}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{integration.description}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isConnected && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDisconnect}
                disabled={disconnecting}
              >
                {disconnecting ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <Unplug className="mr-1 h-4 w-4" />
                )}
                Disconnect
              </Button>
            )}
            {integration.canTest && isConnected && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleTest}
                disabled={testing}
              >
                {testing ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <PlugZap className="mr-1 h-4 w-4" />
                )}
                Test Connection
              </Button>
            )}
          </div>
        </div>

        <form onSubmit={handleSave} className="mt-6 space-y-6">
          {/* REGCHECK */}
          {integration.id === 'regcheck' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="regcheck-user">RegCheck Account Username</Label>
                <Input
                  id="regcheck-user"
                  placeholder="e.g. workshop_sydney"
                  value={values['vehicle.regcheck.username'] || ''}
                  onChange={(e) => handleChange('vehicle.regcheck.username', e.target.value)}
                  required
                />
                <p className="text-xs text-muted-foreground">
                  Your registered account username on RegCheck.org.uk. Lookups consume purchased
                  credits.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="regcheck-country">Default Country</Label>
                  <select
                    id="regcheck-country"
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    value={values['vehicle.regcheck.country'] || 'AU'}
                    onChange={(e) => handleChange('vehicle.regcheck.country', e.target.value)}
                  >
                    <option value="AU">Australia (AU)</option>
                    <option value="NZ">New Zealand (NZ)</option>
                    <option value="US">United States (US)</option>
                    <option value="IE">Ireland (IE)</option>
                    <option value="UK">United Kingdom (UK)</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="regcheck-state">Default Australian State</Label>
                  <select
                    id="regcheck-state"
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    value={values['vehicle.regcheck.state'] || 'NSW'}
                    onChange={(e) => handleChange('vehicle.regcheck.state', e.target.value)}
                  >
                    <option value="NSW">New South Wales (NSW)</option>
                    <option value="VIC">Victoria (VIC)</option>
                    <option value="QLD">Queensland (QLD)</option>
                    <option value="WA">Western Australia (WA)</option>
                    <option value="SA">South Australia (SA)</option>
                    <option value="TAS">Tasmania (TAS)</option>
                    <option value="ACT">Australian Capital Territory (ACT)</option>
                    <option value="NT">Northern Territory (NT)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* STATENS VEGVESEN */}
          {integration.id === 'vegvesen' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="vegvesen-api-key">Statens vegvesen API Key</Label>
                <Input
                  id="vegvesen-api-key"
                  type="password"
                  placeholder="Enter your SVV-Authorization API Key"
                  value={values['vehicle.vegvesen.apiKey'] || ''}
                  onChange={(e) => handleChange('vehicle.vegvesen.apiKey', e.target.value)}
                  required
                />
                <p className="text-xs text-muted-foreground">
                  Obtained from Statens vegvesen &ldquo;Din side&rdquo;. Enables official technical
                  data and APK inspection date queries.
                </p>
              </div>
            </div>
          )}

          {/* OPENAPI AUTOMOTIVE */}
          {integration.id === 'openapi-automotive' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="openapi-token">OpenAPI.com Bearer Token</Label>
                <Input
                  id="openapi-token"
                  type="password"
                  placeholder="Enter your console.openapi.com token"
                  value={values['vehicle.openapi.token'] || ''}
                  onChange={(e) => handleChange('vehicle.openapi.token', e.target.value)}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="openapi-country">Default Country</Label>
                <select
                  id="openapi-country"
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  value={values['vehicle.openapi.country'] || 'GB'}
                  onChange={(e) => handleChange('vehicle.openapi.country', e.target.value)}
                >
                  <option value="GB">United Kingdom (UK)</option>
                  <option value="FR">France (FR)</option>
                  <option value="IT">Italy (IT)</option>
                  <option value="ES">Spain (ES)</option>
                  <option value="PT">Portugal (PT)</option>
                </select>
              </div>
            </div>
          )}

          {/* GOOGLE CALENDAR */}
          {integration.id === 'google-calendar' && (
            <div className="space-y-6">
              <div className="rounded-xl border bg-muted/40 p-4">
                <h3 className="font-semibold text-sm">OAuth 2.0 Connection</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Connect your Google account to automatically push scheduled work orders and check
                  technician availability.
                </p>
                <div className="mt-4">
                  <Button asChild variant="default" size="sm">
                    <a href="/api/integrations/oauth/google/authorize">
                      Connect with Google Calendar
                      <ExternalLink className="ml-1 h-3.5 w-3.5" />
                    </a>
                  </Button>
                </div>
              </div>

              <div className="space-y-4 pt-2">
                <h4 className="text-sm font-semibold">
                  Custom Google Cloud App Credentials (Optional)
                </h4>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="google-client-id">OAuth Client ID</Label>
                    <Input
                      id="google-client-id"
                      placeholder="*.apps.googleusercontent.com"
                      value={values['calendar.google.clientId'] || ''}
                      onChange={(e) => handleChange('calendar.google.clientId', e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="google-client-secret">OAuth Client Secret</Label>
                    <Input
                      id="google-client-secret"
                      type="password"
                      placeholder="GOCSPX-*"
                      value={values['calendar.google.clientSecret'] || ''}
                      onChange={(e) => handleChange('calendar.google.clientSecret', e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="google-cal-name">Target Calendar Name / ID</Label>
                  <Input
                    id="google-cal-name"
                    placeholder="primary or workshop@gmail.com"
                    value={values['calendar.google.calendarName'] || ''}
                    onChange={(e) => handleChange('calendar.google.calendarName', e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* MICROSOFT 365 */}
          {integration.id === 'microsoft-365' && (
            <div className="space-y-6">
              <div className="rounded-xl border bg-muted/40 p-4">
                <h3 className="font-semibold text-sm">Microsoft Entra ID Connection</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Connect your Microsoft 365 / Outlook account to synchronize appointments and Teams
                  video meeting links.
                </p>
                <div className="mt-4">
                  <Button asChild variant="default" size="sm">
                    <a href="/api/integrations/oauth/microsoft/authorize">
                      Connect with Microsoft 365
                      <ExternalLink className="ml-1 h-3.5 w-3.5" />
                    </a>
                  </Button>
                </div>
              </div>

              <div className="space-y-4 pt-2">
                <h4 className="text-sm font-semibold">Custom Azure App Credentials (Optional)</h4>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="ms-client-id">Application (Client) ID</Label>
                    <Input
                      id="ms-client-id"
                      placeholder="Enter Azure Application ID"
                      value={values['calendar.microsoft.clientId'] || ''}
                      onChange={(e) => handleChange('calendar.microsoft.clientId', e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="ms-client-secret">Client Secret</Label>
                    <Input
                      id="ms-client-secret"
                      type="password"
                      placeholder="Enter Azure Client Secret"
                      value={values['calendar.microsoft.clientSecret'] || ''}
                      onChange={(e) =>
                        handleChange('calendar.microsoft.clientSecret', e.target.value)
                      }
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ZOOM */}
          {integration.id === 'zoom' && (
            <div className="space-y-6">
              <div className="rounded-xl border bg-muted/40 p-4">
                <h3 className="font-semibold text-sm">Zoom Video Consultations</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Connect Zoom to enable remote diagnosis video consultations. Customer-safe join
                  links are provided on bookings.
                </p>
                <div className="mt-4">
                  <Button asChild variant="default" size="sm">
                    <a href="/api/integrations/oauth/zoom/authorize">
                      Connect with Zoom
                      <ExternalLink className="ml-1 h-3.5 w-3.5" />
                    </a>
                  </Button>
                </div>
              </div>

              <div className="space-y-4 pt-2">
                <h4 className="text-sm font-semibold">Custom Zoom App Credentials (Optional)</h4>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="zoom-client-id">Zoom Client ID</Label>
                    <Input
                      id="zoom-client-id"
                      placeholder="Enter Zoom Client ID"
                      value={values['video.zoom.clientId'] || ''}
                      onChange={(e) => handleChange('video.zoom.clientId', e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="zoom-client-secret">Zoom Client Secret</Label>
                    <Input
                      id="zoom-client-secret"
                      type="password"
                      placeholder="Enter Zoom Client Secret"
                      value={values['video.zoom.clientSecret'] || ''}
                      onChange={(e) => handleChange('video.zoom.clientSecret', e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* QUICKBOOKS ONLINE */}
          {integration.id === 'quickbooks' && (
            <div className="space-y-6">
              <div className="rounded-xl border bg-muted/40 p-4">
                <h3 className="font-semibold text-sm">Intuit QuickBooks Online Connection</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Synchronizes customers, issued invoices (with 10% Australian GST &amp; integer
                  cents), and payments into your QuickBooks general ledger.
                </p>
                <div className="mt-4">
                  <Button asChild variant="default" size="sm">
                    <a href="/api/integrations/oauth/quickbooks/authorize">
                      Connect to QuickBooks
                      <ExternalLink className="ml-1 h-3.5 w-3.5" />
                    </a>
                  </Button>
                </div>
              </div>

              <div className="space-y-4 pt-2">
                <h4 className="text-sm font-semibold">QuickBooks Configuration</h4>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="qb-client-id">Intuit Client ID</Label>
                    <Input
                      id="qb-client-id"
                      placeholder="Enter Intuit App Client ID"
                      value={values['accounting.quickbooks.clientId'] || ''}
                      onChange={(e) =>
                        handleChange('accounting.quickbooks.clientId', e.target.value)
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="qb-client-secret">Intuit Client Secret</Label>
                    <Input
                      id="qb-client-secret"
                      type="password"
                      placeholder="Enter Intuit App Client Secret"
                      value={values['accounting.quickbooks.clientSecret'] || ''}
                      onChange={(e) =>
                        handleChange('accounting.quickbooks.clientSecret', e.target.value)
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="qb-realm-id">Company Realm ID</Label>
                    <Input
                      id="qb-realm-id"
                      placeholder="e.g. 1234567890"
                      value={values['accounting.quickbooks.realmId'] || ''}
                      onChange={(e) =>
                        handleChange('accounting.quickbooks.realmId', e.target.value)
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="qb-sandbox">Environment Mode</Label>
                    <select
                      id="qb-sandbox"
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                      value={values['accounting.quickbooks.useSandbox'] || 'false'}
                      onChange={(e) =>
                        handleChange('accounting.quickbooks.useSandbox', e.target.value)
                      }
                    >
                      <option value="false">Production (Live)</option>
                      <option value="true">Sandbox (Development)</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t pt-5">
            <Button type="submit" disabled={saving}>
              {saving ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-1 h-4 w-4" />
              )}
              Save Configuration
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
