'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import {
  Car,
  CheckSquare,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Link2,
  Loader2,
  Search,
  Share2,
  Shield,
  Trash2,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { setSettings } from '@/features/settings/Actions/settingsActions'
import { getShareLinkRows } from '@/features/share-links/Actions/getShareLinkRows'
import { revokeShareLinks } from '@/features/share-links/Actions/revokeShareLinks'
import { setShareLinkExpiry } from '@/features/share-links/Actions/setShareLinkExpiry'
import {
  type ShareLinkSettings,
  updateShareLinkSettings,
} from '@/features/share-links/Actions/shareLinkActions'
import {
  type ShareLinkPage,
  type ShareLinkRow,
  type ShareLinkRowKind,
  type ShareLinkStatusFilter,
  shareLinkKey,
} from '@/features/share-links/Schema/shareLinkSchema'
import {
  SHARE_EXPIRY_MAX_DAYS,
  SHARE_EXPIRY_MODES,
  SHARE_EXPIRY_SETTING_KEYS,
  SHARE_KINDS,
  type ShareExpiryMode,
  type ShareExpiryRules,
  type ShareKind,
} from '@/lib/share-expiry'

function publicPathForRow(orgId: string, row: ShareLinkRow): string {
  switch (row.kind) {
    case 'invoice':
      return `/share/invoice/${orgId}/${row.token}`
    case 'quote':
      return `/share/quote/${orgId}/${row.token}`
    case 'inspection':
      return `/share/inspection/${orgId}/${row.token}`
    case 'statusReport':
      return `/share/status-report/${orgId}/${row.token}`
  }
}

function formatShortDate(iso: string | null): string {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium' }).format(new Date(iso))
  } catch {
    return iso.slice(0, 10)
  }
}

export function ShareLinksClient({
  initialSettings,
  initialRules,
  initialPage,
  appUrl,
}: {
  initialSettings: ShareLinkSettings
  initialRules: ShareExpiryRules
  initialPage: ShareLinkPage
  appUrl: string
}) {
  const t = useTranslations('settings.shareLinks')
  const [settings, setSecuritySettings] = useState<ShareLinkSettings>(initialSettings)
  const [rules, setRules] = useState<ShareExpiryRules>(initialRules)
  const [saving, setSaving] = useState(false)
  const [savingRules, setSavingRules] = useState(false)

  const [pageData, setPageData] = useState<ShareLinkPage>(initialPage)
  const [statusFilter, setStatusFilter] = useState<ShareLinkStatusFilter>('active')
  const [kindFilter, setKindFilter] = useState<ShareLinkRowKind | 'all'>('all')
  const [search, setSearch] = useState('')
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [isRefreshing, startRefresh] = useTransition()
  const [busyRowKey, setBusyRowKey] = useState<string | null>(null)
  const [overrideDateMap, setOverrideDateMap] = useState<Record<string, string>>({})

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

  const refreshRows = (
    nextStatus: ShareLinkStatusFilter = statusFilter,
    nextKind: ShareLinkRowKind | 'all' = kindFilter,
    nextSearch: string = search
  ) => {
    startRefresh(async () => {
      const res = await getShareLinkRows({
        status: nextStatus,
        kind: nextKind,
        search: nextSearch,
      })
      if (res.success && res.data) {
        setPageData(res.data)
        setSelectedKeys(new Set())
      } else {
        toast.error(res.error ?? t('list.loadFailed'))
      }
    })
  }

  const handleSaveRules = async () => {
    setSavingRules(true)
    try {
      const payload: Record<string, string> = {}
      for (const kind of SHARE_KINDS) {
        const keys = SHARE_EXPIRY_SETTING_KEYS[kind]
        const days = Math.min(
          Math.max(1, Math.floor(rules[kind].days || 30)),
          SHARE_EXPIRY_MAX_DAYS
        )
        payload[keys.mode] = rules[kind].mode
        payload[keys.days] = String(days)
      }
      const res = await setSettings(payload)
      if (!res.success) {
        toast.error(res.error ?? t('saveFailed'))
        return
      }
      toast.success(t('saved'))
      refreshRows()
    } finally {
      setSavingRules(false)
    }
  }

  const handleCopy = async (row: ShareLinkRow) => {
    const path = publicPathForRow(pageData.organizationId, row)
    const origin = appUrl || (typeof window !== 'undefined' ? window.location.origin : '')
    try {
      await navigator.clipboard.writeText(`${origin}${path}`)
      toast.success(t('list.copy'))
    } catch {
      toast.error(t('list.copyFailed'))
    }
  }

  const handleRevokeOne = async (row: ShareLinkRow) => {
    if (row.kind === 'statusReport') return
    const key = shareLinkKey(row)
    setBusyRowKey(key)
    try {
      const res = await revokeShareLinks({ links: [{ kind: row.kind, id: row.id }] })
      if (!res.success) {
        toast.error(res.error ?? t('list.bulkRevokeFailed'))
        return
      }
      toast.success(t('list.revoked'))
      refreshRows()
    } finally {
      setBusyRowKey(null)
    }
  }

  const handleRevokeSelected = async () => {
    const chosen = pageData.rows.filter(
      (r): r is ShareLinkRow & { kind: ShareKind } =>
        r.kind !== 'statusReport' && selectedKeys.has(shareLinkKey(r))
    )
    if (chosen.length === 0) return
    const res = await revokeShareLinks({
      links: chosen.map((r) => ({ kind: r.kind, id: r.id })),
    })
    if (!res.success || !res.data) {
      toast.error(res.error ?? t('list.bulkRevokeFailed'))
      return
    }
    toast.success(t('list.bulkRevoked', { count: res.data.removed }))
    refreshRows()
  }

  const handleExpiryChoice = async (
    row: ShareLinkRow,
    choice: 'workshop' | 'never' | 'date',
    date?: string
  ) => {
    if (row.kind === 'statusReport') return
    const key = shareLinkKey(row)
    setBusyRowKey(key)
    try {
      const res = await setShareLinkExpiry({ kind: row.kind, id: row.id, choice, date })
      if (!res.success) {
        toast.error(res.error ?? t('saveFailed'))
        return
      }
      toast.success(t('saved'))
      refreshRows()
    } finally {
      setBusyRowKey(null)
    }
  }

  const revocableRows = pageData.rows.filter((r) => r.kind !== 'statusReport')
  const allSelected =
    revocableRows.length > 0 && revocableRows.every((r) => selectedKeys.has(shareLinkKey(r)))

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
                setSecuritySettings((prev) => ({
                  ...prev,
                  defaultExpiryDays: Number.parseInt(val, 10),
                }))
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

          <div className="flex items-center justify-between border-t pt-4">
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
                setSecuritySettings((prev) => ({ ...prev, requireTermsAcceptance: checked }))
              }
            />
          </div>

          <div className="flex items-center justify-between border-t pt-4">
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
                setSecuritySettings((prev) => ({ ...prev, allowCustomerPdfDownload: checked }))
              }
            />
          </div>

          <div className="flex items-center justify-between border-t pt-4">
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
                setSecuritySettings((prev) => ({ ...prev, showConditionMapOnShare: checked }))
              }
            />
          </div>

          <div className="flex justify-end pt-4">
            <Button type="button" onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Share Settings
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Per-document-kind expiry rules (ELv2 adapted) */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-primary" />
            <CardTitle>{t('rules.title')}</CardTitle>
          </div>
          <CardDescription>{t('rules.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {SHARE_KINDS.map((kind) => {
            const rule = rules[kind]
            const modes = SHARE_EXPIRY_MODES[kind]
            return (
              <div
                key={kind}
                className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <Label className="text-base">{t(`rules.kind.${kind}`)}</Label>
                  <p className="text-xs text-muted-foreground">{t(`rules.hint.${rule.mode}`)}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={rule.mode}
                    onValueChange={(val) =>
                      setRules((prev) => ({
                        ...prev,
                        [kind]: { ...prev[kind], mode: val as ShareExpiryMode },
                      }))
                    }
                  >
                    <SelectTrigger className="w-[210px]" aria-label={t(`rules.kind.${kind}`)}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {modes.map((m) => (
                        <SelectItem key={m} value={m}>
                          {t(`rules.mode.${m}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {rule.mode !== 'never' && (
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="number"
                        min={1}
                        max={SHARE_EXPIRY_MAX_DAYS}
                        value={rule.days}
                        onChange={(e) => {
                          const parsed = Number.parseInt(e.target.value, 10)
                          setRules((prev) => ({
                            ...prev,
                            [kind]: { ...prev[kind], days: Number.isFinite(parsed) ? parsed : 1 },
                          }))
                        }}
                        className="w-20 font-mono text-sm"
                        aria-label={t('rules.daysLabel', { kind: t(`rules.kind.${kind}`) })}
                      />
                      <span className="text-xs text-muted-foreground">{t('rules.days')}</span>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
          <p className="text-xs text-muted-foreground">{t('rules.appliesNote')}</p>
          <div className="flex justify-end">
            <Button type="button" onClick={handleSaveRules} disabled={savingRules}>
              {savingRules && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('save')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Active / Expired Share Links Manager */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Link2 className="h-5 w-5 text-primary" />
            <CardTitle>{t('list.title')}</CardTitle>
          </div>
          <CardDescription>{t('list.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              className="flex flex-wrap items-center gap-2"
              role="group"
              aria-label={t('list.statusLabel')}
            >
              {(['active', 'expired', 'all'] as const).map((status) => {
                const count =
                  status === 'active'
                    ? pageData.counts.active
                    : status === 'expired'
                      ? pageData.counts.expired
                      : pageData.counts.active + pageData.counts.expired
                const active = statusFilter === status
                return (
                  <Button
                    key={status}
                    type="button"
                    size="sm"
                    variant={active ? 'default' : 'outline'}
                    onClick={() => {
                      setStatusFilter(status)
                      refreshRows(status, kindFilter, search)
                    }}
                  >
                    {t(`list.status.${status}`)} ({count})
                  </Button>
                )
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={kindFilter}
                onValueChange={(val) => {
                  const nextKind = val as ShareLinkRowKind | 'all'
                  setKindFilter(nextKind)
                  refreshRows(statusFilter, nextKind, search)
                }}
              >
                <SelectTrigger className="w-[170px]" aria-label={t('list.kindLabel')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('list.kind.all')}</SelectItem>
                  <SelectItem value="invoice">{t('list.kind.invoice')}</SelectItem>
                  <SelectItem value="quote">{t('list.kind.quote')}</SelectItem>
                  <SelectItem value="inspection">{t('list.kind.inspection')}</SelectItem>
                  <SelectItem value="statusReport">{t('list.kind.statusReport')}</SelectItem>
                </SelectContent>
              </Select>

              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => {
                    const nextSearch = e.target.value
                    setSearch(nextSearch)
                    refreshRows(statusFilter, kindFilter, nextSearch)
                  }}
                  placeholder={t('list.searchPlaceholder')}
                  className="w-56 pl-8 text-sm"
                />
              </div>
            </div>
          </div>

          {selectedKeys.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2">
              <div className="flex items-center gap-2 text-xs font-medium">
                <CheckSquare className="h-4 w-4 text-primary" />
                <span>{t('list.selectedCount', { count: selectedKeys.size })}</span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelectedKeys(new Set())}
                >
                  {t('list.clearSelection')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={handleRevokeSelected}
                >
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                  {t('list.removeSelected')}
                </Button>
              </div>
            </div>
          )}

          {isRefreshing ? (
            <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading…
            </div>
          ) : pageData.rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {search.trim() ? t('list.emptyFiltered') : t(`list.empty.${statusFilter}`)}
            </p>
          ) : (
            <div className="space-y-2">
              {revocableRows.length > 0 && (
                <div className="flex items-center gap-2 px-2 pb-1 text-xs text-muted-foreground">
                  <Checkbox
                    checked={allSelected}
                    aria-label={t('list.selectAll')}
                    onCheckedChange={(checked) => {
                      if (checked) {
                        setSelectedKeys(new Set(revocableRows.map(shareLinkKey)))
                      } else {
                        setSelectedKeys(new Set())
                      }
                    }}
                  />
                  <span>{t('list.selectAll')}</span>
                </div>
              )}

              {pageData.rows.map((row) => {
                const key = shareLinkKey(row)
                const busy = busyRowKey === key
                const selected = selectedKeys.has(key)
                const dateValue = overrideDateMap[key] ?? row.expiry.dateInput
                return (
                  <div
                    key={key}
                    className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      {row.kind !== 'statusReport' ? (
                        <Checkbox
                          checked={selected}
                          aria-label={t('list.selectRow', { document: row.label })}
                          onCheckedChange={(checked) => {
                            setSelectedKeys((prev) => {
                              const next = new Set(prev)
                              if (checked) next.add(key)
                              else next.delete(key)
                              return next
                            })
                          }}
                          className="mt-1"
                        />
                      ) : (
                        <span className="w-4 shrink-0" />
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className="text-xs">
                            {t(`list.kindOne.${row.kind}`)}
                          </Badge>
                          <Link
                            href={row.href}
                            className="truncate text-sm font-medium hover:underline"
                          >
                            {row.label || row.id}
                          </Link>
                          <Badge
                            variant={row.expiry.expired ? 'destructive' : 'secondary'}
                            className="text-xs"
                          >
                            {row.expiry.kind === 'never'
                              ? t('rules.mode.never')
                              : row.expiry.kind === 'untilPaid'
                                ? t('rules.mode.afterPayment')
                                : formatShortDate(row.expiry.at)}
                          </Badge>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {[row.customer, row.detail].filter(Boolean).join(' · ') || row.id}
                          {row.sharedAt
                            ? ` · ${t('list.sharedOn', { date: formatShortDate(row.sharedAt) })}`
                            : ''}
                          {row.viewCount !== null ? ` · ${row.viewCount} views` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {row.kind !== 'statusReport' && (
                        <>
                          <Select
                            disabled={busy}
                            value={
                              row.expiry.source === 'document' && row.expiry.kind === 'never'
                                ? 'never'
                                : row.expiry.source === 'document' && row.expiry.kind === 'date'
                                  ? 'date'
                                  : 'workshop'
                            }
                            onValueChange={(val) => {
                              if (val === 'workshop' || val === 'never') {
                                handleExpiryChoice(row, val)
                              } else {
                                handleExpiryChoice(row, 'date', dateValue)
                              }
                            }}
                          >
                            <SelectTrigger
                              className="h-8 w-[140px] text-xs"
                              aria-label={`Expiry setting for ${row.label || row.id}`}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="workshop">Workshop rule</SelectItem>
                              <SelectItem value="never">{t('rules.mode.never')}</SelectItem>
                              <SelectItem value="date">Custom date</SelectItem>
                            </SelectContent>
                          </Select>

                          <Input
                            type="date"
                            value={dateValue}
                            disabled={busy}
                            onChange={(e) => {
                              const val = e.target.value
                              setOverrideDateMap((prev) => ({ ...prev, [key]: val }))
                              if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
                                handleExpiryChoice(row, 'date', val)
                              }
                            }}
                            className="h-8 w-[138px] text-xs"
                            aria-label={`Expiry date for ${row.label}`}
                          />
                        </>
                      )}

                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => handleCopy(row)}
                        aria-label={t('list.copy')}
                        title={t('list.copy')}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>

                      <Button asChild type="button" size="icon" variant="ghost">
                        <a
                          href={publicPathForRow(pageData.organizationId, row)}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={t('list.open')}
                          title={t('list.open')}
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      </Button>

                      {row.kind !== 'statusReport' && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => handleRevokeOne(row)}
                          className="text-destructive-text hover:text-destructive-text"
                          aria-label={t('list.revoke')}
                          title={t('list.revoke')}
                        >
                          {busy ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </Button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
