'use client'

import { AppCard } from '@/components/app-card'
import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import Link from 'next/link'
import {
  Bell,
  Copy,
  Check,
  Globe,
  Loader2,
  Image as ImageIcon,
  Palette,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react'
import { ReadOnlyBanner, ReadOnlyWrapper } from '@/app/(authenticated)/settings/read-only-guard'
import { setSetting, setSettings } from '@/features/settings/Actions/settingsActions'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { updatePortalSlug } from '@/features/portal/Actions/portalActions'
import {
  PORTAL_THEMES,
  PORTAL_THEME_ACCENTS,
  type PortalTheme,
  normalizeAccent,
  onAccentFor,
  ON_ACCENT_LIGHT,
} from '@/features/portal/Lib/theme'
import {
  PORTAL_BACKGROUND_TEMPLATES,
  type PortalBackgroundType,
} from '@/features/portal/portal-backgrounds'
import { cn } from '@/lib/utils'

const PORTAL_COLOUR_SWATCHES = [
  { key: 'orange', hex: '#C2410C' },
  { key: 'blue', hex: '#1D4ED8' },
  { key: 'green', hex: '#0F4C3A' },
  { key: 'red', hex: '#B91C1C' },
  { key: 'black', hex: '#14181B' },
] as const

export function CustomerPortalSettings({
  enabled: initialEnabled,
  orgId,
  portalSlug: initialSlug,
  appUrl,
  description: initialDescription,
  hours: initialHours,
  hoursVisible: initialHoursVisible,
  theme: initialTheme,
  accent: initialAccent,
  messagesEnabled: initialMessagesEnabled,
  showTires: initialShowTires,
  serviceRequestAlertsEmail: initialServiceRequestAlertsEmail,
  tireHotelEnabled,
  backgroundType: initialBackgroundType,
  backgroundTemplate: initialBackgroundTemplate,
  backgroundImage: initialBackgroundImage,
}: {
  enabled: boolean
  orgId: string
  portalSlug: string | null
  appUrl: string
  description: string
  hours: string
  hoursVisible: boolean
  theme: PortalTheme
  accent: string
  messagesEnabled: boolean
  showTires: boolean
  serviceRequestAlertsEmail: boolean
  tireHotelEnabled: boolean
  backgroundType: PortalBackgroundType
  backgroundTemplate: string
  backgroundImage: string
}) {
  const router = useRouter()
  const t = useTranslations('settings')
  const [isPending, startTransition] = useTransition()
  const [enabled, setEnabled] = useState(initialEnabled)
  const [copied, setCopied] = useState(false)
  const [slug, setSlug] = useState(initialSlug ?? '')
  const [description, setDescription] = useState(initialDescription)
  const [hours, setHours] = useState(initialHours)
  const [hoursVisible, setHoursVisible] = useState(initialHoursVisible)
  const [theme, setTheme] = useState<PortalTheme>(initialTheme)
  const [accentInput, setAccentInput] = useState(initialAccent)
  const [messagesEnabled, setMessagesEnabled] = useState(initialMessagesEnabled)
  const [showTires, setShowTires] = useState(initialShowTires)
  const [serviceRequestAlertsEmail, setServiceRequestAlertsEmail] = useState(
    initialServiceRequestAlertsEmail
  )
  const [saving, setSaving] = useState(false)
  const [backgroundType, setBackgroundType] = useState<PortalBackgroundType>(initialBackgroundType)
  const [backgroundTemplate, setBackgroundTemplate] = useState(
    initialBackgroundTemplate || PORTAL_BACKGROUND_TEMPLATES[0].id
  )
  const [backgroundImage, setBackgroundImage] = useState(initialBackgroundImage)
  const [bgUploading, setBgUploading] = useState(false)
  const bgFileInputRef = useRef<HTMLInputElement>(null)

  const portalParam = slug || orgId
  const portalUrl = `${appUrl}/portal/${portalParam}`
  // The public booking page. It was only reachable by typing the address by
  // hand: nothing in the app showed it. Like the portal, it takes the slug.
  const bookingUrl = `${appUrl}/book/${portalParam}`
  const [bookingCopied, setBookingCopied] = useState(false)

  const handleToggle = (checked: boolean) => {
    setEnabled(checked)
    startTransition(async () => {
      const result = await setSetting(SETTING_KEYS.PORTAL_ENABLED, checked ? 'true' : 'false')
      if (result.success) {
        toast.success(checked ? t('portal.enabled') : t('portal.disabled'))
        router.refresh()
      } else {
        setEnabled(!checked)
        toast.error(result.error ?? t('portal.failedUpdate'))
      }
    })
  }

  const handleCopyBooking = async () => {
    await navigator.clipboard.writeText(bookingUrl)
    setBookingCopied(true)
    toast.success(t('portal.bookingUrlCopied'))
    setTimeout(() => setBookingCopied(false), 2000)
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(portalUrl)
    setCopied(true)
    toast.success(t('portal.urlCopied'))
    setTimeout(() => setCopied(false), 2000)
  }

  const slugDirty = slug !== (initialSlug ?? '')
  const trimmedAccent = accentInput.trim()
  const normalizedAccent = trimmedAccent === '' ? '' : (normalizeAccent(trimmedAccent) ?? null)
  const accentInvalid = trimmedAccent !== '' && normalizedAccent === null
  const contentDirty =
    description !== initialDescription ||
    hours !== initialHours ||
    hoursVisible !== initialHoursVisible ||
    theme !== initialTheme ||
    (normalizedAccent ?? trimmedAccent) !== initialAccent ||
    messagesEnabled !== initialMessagesEnabled ||
    (tireHotelEnabled && showTires !== initialShowTires) ||
    serviceRequestAlertsEmail !== initialServiceRequestAlertsEmail
  const dirty = slugDirty || contentDirty

  const handleSave = async () => {
    if (accentInvalid) {
      toast.error(t('customerPortal.colour.invalid'))
      return
    }
    setSaving(true)
    try {
      // Save slug first because it affects the portal URL and may fail
      // independently (uniqueness, length validation).
      if (slugDirty) {
        const result = await updatePortalSlug(slug || null)
        if (!result.success) {
          toast.error(result.error ?? t('portal.failedUpdateSlug'))
          return
        }
      }
      if (contentDirty) {
        const payload: Record<string, string> = {
          [SETTING_KEYS.PORTAL_DESCRIPTION]: description,
          [SETTING_KEYS.PORTAL_HOURS]: hours,
          [SETTING_KEYS.PORTAL_HOURS_VISIBLE]: hoursVisible ? 'true' : 'false',
          [SETTING_KEYS.PORTAL_THEME]: theme,
          [SETTING_KEYS.PORTAL_ACCENT]: normalizedAccent ?? '',
          [SETTING_KEYS.PORTAL_MESSAGES]: messagesEnabled ? 'true' : 'false',
          [SETTING_KEYS.SERVICE_REQUEST_ALERTS_EMAIL]: serviceRequestAlertsEmail ? 'true' : 'false',
        }
        if (tireHotelEnabled) {
          payload[SETTING_KEYS.PORTAL_SHOW_TIRES] = showTires ? 'true' : 'false'
        }
        const result = await setSettings(payload)
        if (!result.success) {
          toast.error(result.error ?? t('portal.failedUpdate'))
          return
        }
      }
      toast.success(t('customerPortal.savedToast'))
      router.refresh()
    } finally {
      setSaving(false)
    }
  }

  const persistBackground = async (next: {
    type?: PortalBackgroundType
    template?: string
    image?: string
  }) => {
    const type = next.type ?? backgroundType
    const template = next.template ?? backgroundTemplate
    const image = next.image ?? backgroundImage
    const result = await setSettings({
      [SETTING_KEYS.PORTAL_BACKGROUND_TYPE]: type,
      [SETTING_KEYS.PORTAL_BACKGROUND_TEMPLATE]: template,
      [SETTING_KEYS.PORTAL_BACKGROUND_IMAGE]: image,
    })
    if (result.success) {
      router.refresh()
    } else {
      toast.error(result.error ?? t('portal.failedUpdate'))
    }
    return result.success
  }

  const handleBackgroundTypeChange = async (value: PortalBackgroundType) => {
    setBackgroundType(value)
    await persistBackground({ type: value })
  }

  const handleTemplateChoose = async (id: string) => {
    setBackgroundTemplate(id)
    // Picking a template implies switching to template mode.
    if (backgroundType !== 'template') setBackgroundType('template')
    await persistBackground({ type: 'template', template: id })
  }

  const handleBackgroundUpload = async (file: File) => {
    setBgUploading(true)
    const toastId = toast.loading(t('portal.background.uploading'))
    try {
      const formData = new FormData()
      formData.append('file', file)
      const res = await fetch('/api/protected/upload/portal-background', {
        method: 'POST',
        body: formData,
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        toast.error(err.error || t('portal.background.uploadFailed'), { id: toastId })
        return
      }
      const data = (await res.json()) as { url: string }
      setBackgroundImage(data.url)
      // Switching to image mode automatically.
      setBackgroundType('image')
      await persistBackground({ type: 'image', image: data.url })
      toast.success(t('portal.background.uploaded'), { id: toastId })
    } catch {
      toast.error(t('portal.background.uploadFailed'), { id: toastId })
    } finally {
      setBgUploading(false)
    }
  }

  const handleBackgroundRemove = async () => {
    setBackgroundImage('')
    // Fall back to template mode when an image is removed.
    setBackgroundType('template')
    await persistBackground({ type: 'template', image: '' })
  }

  return (
    <div className="space-y-6">
      <ReadOnlyBanner />
      <ReadOnlyWrapper>
        <AppCard
          icon={Globe}
          title={t('portal.title')}
          description={t('portal.description')}
          contentClassName="space-y-6"
          footer={
            enabled ? (
              <div className="flex justify-end">
                <Button type="button" size="sm" onClick={handleSave} disabled={saving || !dirty}>
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {t('portal.save')}
                </Button>
              </div>
            ) : undefined
          }
        >
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="portal-enabled">{t('portal.enablePortal')}</Label>
              <p className="text-xs text-muted-foreground">{t('portal.enablePortalHint')}</p>
            </div>
            <Switch
              id="portal-enabled"
              checked={enabled}
              onCheckedChange={handleToggle}
              disabled={isPending}
            />
          </div>

          {enabled && (
            <>
              <div className="space-y-2">
                <Label htmlFor="portal-slug">{t('portal.customSlug')}</Label>
                <Input
                  id="portal-slug"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/\s/g, ''))}
                  placeholder="e.g. my_shop"
                  className="font-mono text-sm"
                />
                <p className="text-xs text-muted-foreground">{t('portal.slugHint')}</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="portal-description">{t('portal.descriptionLabel')}</Label>
                <Textarea
                  id="portal-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t('portal.descriptionPlaceholder')}
                  rows={4}
                />
                <p className="text-xs text-muted-foreground">{t('portal.descriptionHint')}</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="portal-hours">{t('portal.hoursLabel')}</Label>
                <Textarea
                  id="portal-hours"
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  placeholder={t('portal.hoursPlaceholder')}
                  rows={4}
                />
                <p className="text-xs text-muted-foreground">{t('portal.hoursHint')}</p>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-md border p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="portal-hours-visible">{t('portal.showHoursLabel')}</Label>
                  <p className="text-xs text-muted-foreground">{t('portal.showHoursHint')}</p>
                </div>
                <Switch
                  id="portal-hours-visible"
                  checked={hoursVisible}
                  onCheckedChange={setHoursVisible}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="portal-url">{t('portal.portalUrl')}</Label>
                <div className="flex gap-2">
                  <Input id="portal-url" value={portalUrl} readOnly className="font-mono text-sm" />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={handleCopy}
                    aria-label={t('portal.copyUrl')}
                  >
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">{t('portal.shareHint')}</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="booking-url">{t('portal.bookingUrl')}</Label>
                <div className="flex gap-2">
                  <Input
                    id="booking-url"
                    value={bookingUrl}
                    readOnly
                    className="font-mono text-sm"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={handleCopyBooking}
                    aria-label={t('portal.copyBookingUrl')}
                  >
                    {bookingCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">{t('portal.bookingHint')}</p>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-md border p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="portal-service-alerts">
                    {t('portal.serviceRequestNotifyToggle')}
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    {t('portal.serviceRequestNotifyHint')}
                  </p>
                </div>
                <Switch
                  id="portal-service-alerts"
                  checked={serviceRequestAlertsEmail}
                  onCheckedChange={setServiceRequestAlertsEmail}
                />
              </div>

              {/* Requests are submitted here but the alert that announces them
                    is configured on another page. Without a pointer, an operator
                    turning the portal on has no reason to go looking for it. */}
              <div className="flex items-start gap-2 rounded-md border bg-muted/40 p-3">
                <Bell className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <p className="text-xs text-muted-foreground">
                  {t('portal.serviceRequestAlertsHint')}{' '}
                  <Link href="/settings/alerts" className="text-brand-text hover:underline">
                    {t('portal.serviceRequestAlertsLink')}
                  </Link>
                </p>
              </div>
            </>
          )}
        </AppCard>

        {enabled && (
          <AppCard
            icon={ImageIcon}
            title={t('portal.background.title')}
            description={t('portal.background.description')}
            contentClassName="space-y-6"
          >
            {/* Type selector */}
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'none', label: t('portal.background.typeNone') },
                  { id: 'template', label: t('portal.background.typeTemplate') },
                  { id: 'image', label: t('portal.background.typeImage') },
                ] as { id: PortalBackgroundType; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleBackgroundTypeChange(opt.id)}
                  className={cn(
                    'rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
                    backgroundType === opt.id
                      ? 'border-brand bg-brand/10 text-brand-text'
                      : 'border-input bg-background hover:bg-muted'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Template grid */}
            {backgroundType === 'template' && (
              <div className="space-y-2">
                <Label>{t('portal.background.chooseTemplate')}</Label>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {PORTAL_BACKGROUND_TEMPLATES.map((tpl) => {
                    const selected = backgroundTemplate === tpl.id
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleTemplateChoose(tpl.id)}
                        className={cn(
                          'group relative h-24 overflow-hidden rounded-lg border-2 transition-all',
                          selected
                            ? 'border-brand ring-2 ring-brand/30'
                            : 'border-input hover:border-brand/50'
                        )}
                        aria-pressed={selected}
                      >
                        <div className={cn('absolute inset-0', tpl.className)} />
                        <span className="absolute inset-x-0 bottom-0 bg-background/80 px-2 py-1 text-xs font-medium backdrop-blur-sm">
                          {t(`portal.background.templateNames.${tpl.labelKey}`)}
                        </span>
                        {selected && (
                          <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Image upload */}
            {backgroundType === 'image' && (
              <div className="space-y-3">
                <Label>{t('portal.background.uploadLabel')}</Label>
                <div className="flex items-center gap-4">
                  <div className="relative h-24 w-40 shrink-0 overflow-hidden rounded-lg border bg-muted">
                    {backgroundImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/api/public/portal-bg/${portalParam}?v=${encodeURIComponent(backgroundImage)}`}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <ImageIcon className="h-6 w-6 text-muted-foreground/50" />
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => bgFileInputRef.current?.click()}
                      disabled={bgUploading}
                    >
                      {bgUploading ? (
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="mr-1.5 h-3.5 w-3.5" />
                      )}
                      {backgroundImage
                        ? t('portal.background.replace')
                        : t('portal.background.upload')}
                    </Button>
                    {backgroundImage && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive-text hover:text-destructive-text"
                        onClick={handleBackgroundRemove}
                      >
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                        {t('portal.background.remove')}
                      </Button>
                    )}
                  </div>
                  <input
                    ref={bgFileInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) handleBackgroundUpload(file)
                      e.target.value = ''
                    }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">{t('portal.background.uploadHint')}</p>
              </div>
            )}
          </AppCard>
        )}

        {enabled && (
          <AppCard
            icon={Palette}
            title={t('customerPortal.look.title')}
            description={t('customerPortal.look.description')}
            contentClassName="space-y-6"
            footer={
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  data-save-shortcut
                  onClick={handleSave}
                  disabled={saving || !dirty || accentInvalid}
                >
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {t('portal.save')}
                </Button>
              </div>
            }
          >
            <div className="space-y-2">
              <Label>{t('customerPortal.theme.legend')}</Label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                {PORTAL_THEMES.map((themeId) => {
                  const selected = theme === themeId
                  return (
                    <button
                      key={themeId}
                      type="button"
                      onClick={() => setTheme(themeId)}
                      aria-pressed={selected}
                      className={cn(
                        'flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors',
                        selected
                          ? 'border-brand bg-brand/10 text-foreground'
                          : 'border-input bg-background hover:bg-muted'
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-sm font-semibold">
                          {t(`customerPortal.theme.${themeId}.name`)}
                        </span>
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-black/15"
                          style={{ backgroundColor: PORTAL_THEME_ACCENTS[themeId] }}
                          aria-hidden
                        />
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {t(`customerPortal.theme.${themeId}.tagline`)}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="space-y-3 border-t pt-4">
              <div>
                <Label htmlFor="portal-accent-hex">{t('customerPortal.colour.title')}</Label>
                <p className="text-xs text-muted-foreground">
                  {t('customerPortal.colour.description')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {PORTAL_COLOUR_SWATCHES.map((swatch) => {
                  const effective = normalizedAccent ?? PORTAL_THEME_ACCENTS[theme]
                  const active = effective === swatch.hex
                  return (
                    <button
                      key={swatch.key}
                      type="button"
                      onClick={() => setAccentInput(swatch.hex)}
                      aria-label={t(`customerPortal.colour.${swatch.key}`)}
                      aria-pressed={active}
                      className={cn(
                        'h-7 w-7 rounded-full border-2 transition-transform hover:scale-105',
                        active ? 'border-foreground ring-2 ring-brand/40' : 'border-transparent'
                      )}
                      style={{ backgroundColor: swatch.hex }}
                    />
                  )
                })}
                <Input
                  id="portal-accent-hex"
                  value={accentInput}
                  onChange={(e) => setAccentInput(e.target.value)}
                  placeholder={PORTAL_THEME_ACCENTS[theme]}
                  className="w-32 font-mono text-sm"
                  aria-label={t('customerPortal.colour.hexLabel')}
                />
                {accentInput.trim() !== '' && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setAccentInput('')}
                  >
                    {t('customerPortal.colour.useTheme')}
                  </Button>
                )}
                {(() => {
                  const previewAccent = normalizedAccent ?? PORTAL_THEME_ACCENTS[theme]
                  const previewInk = onAccentFor(previewAccent)
                  return (
                    <span
                      className="inline-flex items-center rounded-md px-3 py-1.5 text-xs font-semibold"
                      style={{ backgroundColor: previewAccent, color: previewInk }}
                    >
                      {t('customerPortal.colour.sample')}
                    </span>
                  )
                })()}
              </div>
              {accentInvalid ? (
                <p className="text-xs text-destructive-text">
                  {t('customerPortal.colour.invalid')}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {(() => {
                    const effective = normalizedAccent ?? PORTAL_THEME_ACCENTS[theme]
                    const ink = onAccentFor(effective)
                    return ink === ON_ACCENT_LIGHT
                      ? t('customerPortal.colour.inkLight')
                      : t('customerPortal.colour.inkDark')
                  })()}
                </p>
              )}
            </div>
          </AppCard>
        )}

        {enabled && (
          <AppCard
            icon={SlidersHorizontal}
            title={t('customerPortal.features.title')}
            description={t('customerPortal.features.description')}
            contentClassName="space-y-4"
            footer={
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSave}
                  disabled={saving || !dirty || accentInvalid}
                >
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {t('portal.save')}
                </Button>
              </div>
            }
          >
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <Label htmlFor="portal-feature-messages">
                  {t('customerPortal.features.messages')}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t('customerPortal.features.messagesHint')}
                </p>
              </div>
              <Switch
                id="portal-feature-messages"
                checked={messagesEnabled}
                onCheckedChange={setMessagesEnabled}
              />
            </div>

            {tireHotelEnabled && (
              <div className="flex items-center justify-between gap-4 border-t pt-4">
                <div className="space-y-0.5">
                  <Label htmlFor="portal-feature-tires">{t('customerPortal.features.tires')}</Label>
                  <p className="text-xs text-muted-foreground">
                    {t('customerPortal.features.tiresHint')}
                  </p>
                </div>
                <Switch
                  id="portal-feature-tires"
                  checked={showTires}
                  onCheckedChange={setShowTires}
                />
              </div>
            )}
          </AppCard>
        )}
      </ReadOnlyWrapper>
    </div>
  )
}
