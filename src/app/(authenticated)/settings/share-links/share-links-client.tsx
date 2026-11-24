'use client'

import { useState } from 'react'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'
import { Loader2, Share2, Shield, FileText, Car } from 'lucide-react'
import {
  type ShareLinkSettings,
  updateShareLinkSettings,
} from '@/features/share-links/Actions/shareLinkActions'

export function ShareLinksClient({ initialSettings }: { initialSettings: ShareLinkSettings }) {
  const [settings, setSettings] = useState<ShareLinkSettings>(initialSettings)
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    setSaving(true)
    try {
      const res = await updateShareLinkSettings(settings)
      if (res?.success) {
        toast.success('Share link settings updated successfully.')
      } else {
        toast.error('Failed to update share link settings.')
      }
    } catch (err) {
      toast.error((err as Error).message || 'Failed to update share link settings.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Public Share Links</h2>
        <p className="text-sm text-muted-foreground">
          Configure security, expiry limits, and customer visibility for shared quotes, invoices,
          and vehicle reports.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Share2 className="h-5 w-5 text-primary" />
            <CardTitle>Share Link Expiry & Security</CardTitle>
          </div>
          <CardDescription>
            Control default lifespan and access restrictions for customer portal links.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label className="text-base">Default Expiry Duration</Label>
              <p className="text-sm text-muted-foreground">
                Public customer links automatically expire after this period.
              </p>
            </div>
            <Select
              value={String(settings.defaultExpiryDays)}
              onValueChange={(val) =>
                setSettings((prev) => ({ ...prev, defaultExpiryDays: parseInt(val, 10) }))
              }
            >
              <SelectTrigger className="w-[180px]" aria-label="Link expiry period">
                <SelectValue placeholder="Select days" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7">7 Days</SelectItem>
                <SelectItem value="14">14 Days</SelectItem>
                <SelectItem value="30">30 Days (Recommended)</SelectItem>
                <SelectItem value="60">60 Days</SelectItem>
                <SelectItem value="90">90 Days</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="border-t pt-4 flex items-center justify-between">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-muted-foreground" />
                <Label className="text-base">Require Terms & Conditions Acceptance</Label>
              </div>
              <p className="text-sm text-muted-foreground">
                Customers must explicitly agree to workshop terms before approving quotes online.
              </p>
            </div>
            <Switch
              aria-label="Require Terms & Conditions Acceptance"
              checked={settings.requireTermsAcceptance}
              onCheckedChange={(checked) =>
                setSettings((prev) => ({ ...prev, requireTermsAcceptance: checked }))
              }
            />
          </div>

          <div className="border-t pt-4 flex items-center justify-between">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-muted-foreground" />
                <Label className="text-base">Allow Customer PDF Download</Label>
              </div>
              <p className="text-sm text-muted-foreground">
                Allow customers to download signed tax invoices and quotes as Australian compliant
                PDFs.
              </p>
            </div>
            <Switch
              aria-label="Allow Customer PDF Download"
              checked={settings.allowCustomerPdfDownload}
              onCheckedChange={(checked) =>
                setSettings((prev) => ({ ...prev, allowCustomerPdfDownload: checked }))
              }
            />
          </div>

          <div className="border-t pt-4 flex items-center justify-between">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <Car className="h-4 w-4 text-muted-foreground" />
                <Label className="text-base">Show Vehicle Condition Map</Label>
              </div>
              <p className="text-sm text-muted-foreground">
                Display the 2D check-in damage inspection map on the public share view.
              </p>
            </div>
            <Switch
              aria-label="Show Vehicle Condition Map"
              checked={settings.showConditionMapOnShare}
              onCheckedChange={(checked) =>
                setSettings((prev) => ({ ...prev, showConditionMapOnShare: checked }))
              }
            />
          </div>

          <div className="pt-4 flex justify-end">
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Share Settings
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
