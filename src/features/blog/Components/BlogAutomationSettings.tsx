'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ExternalLink, Eye, EyeOff, Loader2, ShieldCheck, Sparkles, Wand2 } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  ReadOnlyBanner,
  ReadOnlyWrapper,
  SaveButton,
} from '@/app/(authenticated)/settings/read-only-guard'
import { SECRET_MASK } from '@/lib/secret-settings'
import { BLOG_AI_PROVIDERS, type BlogAiProvider } from '@/features/blog/Schema/blogAutomationSchema'
import {
  generateAndPublishBlogPostNow,
  saveBlogAutomationSettings,
  type BlogAutomationSettingsView,
} from '@/features/blog/Actions/blogAutomationActions'

export function BlogAutomationSettings({
  initial,
  isDemo = false,
}: {
  initial: BlogAutomationSettingsView
  isDemo?: boolean
}) {
  const router = useRouter()
  const [isSaving, startSave] = useTransition()
  const [isGenerating, setIsGenerating] = useState(false)

  const [provider, setProvider] = useState<BlogAiProvider>(initial.provider)
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl)
  const [apiKey, setApiKey] = useState(initial.apiKey)
  const [hasApiKey, setHasApiKey] = useState(initial.hasApiKey)
  const [clearApiKey, setClearApiKey] = useState(false)
  const [showKey, setShowKey] = useState(false)
  const [model, setModel] = useState(initial.model)
  const [autoPublish, setAutoPublish] = useState(initial.autoPublish)
  const [keywords, setKeywords] = useState(initial.keywords)
  const [lastPublishedSlug, setLastPublishedSlug] = useState<string | null>(null)

  const submitSave = () => {
    startSave(async () => {
      const result = await saveBlogAutomationSettings({
        provider,
        baseUrl,
        apiKey: clearApiKey ? '' : apiKey,
        clearApiKey,
        model,
        autoPublish,
        keywords,
      })

      if (result.success) {
        toast.success('AI blog automation settings saved.')
        const savedNewKey = !clearApiKey && Boolean(apiKey.trim())
        if (clearApiKey) {
          setHasApiKey(false)
          setApiKey('')
          setClearApiKey(false)
        } else if (savedNewKey) {
          setHasApiKey(true)
          setApiKey(SECRET_MASK)
        }
        router.refresh()
      } else {
        toast.error(result.error || 'Could not save AI blog automation settings.', {
          action: { label: 'Retry', onClick: () => submitSave() },
        })
      }
    })
  }

  const handleGenerateNow = async () => {
    setIsGenerating(true)
    try {
      const res = await generateAndPublishBlogPostNow()
      if (res.success && res.data?.slug) {
        setLastPublishedSlug(res.data.slug)
        toast.success(`Published "${res.data.title || res.data.slug}"`)
        router.refresh()
      } else {
        toast.error(res.error || 'Failed to generate and publish article.', {
          action: { label: 'Retry', onClick: () => void handleGenerateNow() },
        })
      }
    } catch {
      toast.error('Failed to generate and publish article.', {
        action: { label: 'Retry', onClick: () => void handleGenerateNow() },
      })
    } finally {
      setIsGenerating(false)
    }
  }

  return (
    <div className="space-y-6">
      <ReadOnlyBanner />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Sparkles className="h-5 w-5 text-brand-text" />
            AI Blog Automation
          </h2>
          <p className="text-sm text-muted-foreground">
            Connect an OpenAI-compatible model to auto-publish one original Australian workshop
            article per day to your public WRMS Pro journal.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={hasApiKey ? 'default' : 'secondary'}>
            {hasApiKey ? 'Encrypted Key Saved' : 'No API Key Configured'}
          </Badge>
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/blog">Manage Articles</Link>
          </Button>
        </div>
      </div>

      {isDemo && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-300">
          Automated AI blog publishing is disabled in demo environments so external AI charges are
          never triggered.
        </div>
      )}

      <ReadOnlyWrapper>
        <section className="rounded-2xl border bg-card p-6 space-y-6">
          <div className="flex items-center justify-between gap-4 rounded-xl border bg-muted/30 p-4">
            <div className="space-y-0.5">
              <Label htmlFor="blog-auto-publish" className="text-sm font-medium">
                Auto-publish 1 post/day
              </Label>
              <p className="text-xs text-muted-foreground">
                When enabled and an API key is configured, the daily 06:00 UTC job publishes one
                Australian workshop, GST, fleet, or DVI article per day.
              </p>
            </div>
            <Switch
              id="blog-auto-publish"
              checked={autoPublish}
              onCheckedChange={setAutoPublish}
              disabled={isDemo}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="blog-ai-provider">API Provider</Label>
              <Select
                value={provider}
                onValueChange={(val) => {
                  const next = val as BlogAiProvider
                  setProvider(next)
                  if (!baseUrl.trim()) {
                    setBaseUrl('https://api.openai.com/v1')
                  }
                }}
              >
                <SelectTrigger id="blog-ai-provider">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BLOG_AI_PROVIDERS.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="blog-ai-model">Model Name</Label>
              <Input
                id="blog-ai-model"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="gpt-4o-mini"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="blog-ai-base-url">Base URL (OpenAI-Compatible)</Label>
            <Input
              id="blog-ai-base-url"
              type="url"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.openai.com/v1"
            />
            <p className="text-xs text-muted-foreground">
              Requests are sent to{' '}
              <code>{baseUrl.replace(/\/+$/, '') || '...'}/chat/completions</code>.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="blog-ai-key">API Key</Label>
              {hasApiKey && !clearApiKey && (
                <button
                  type="button"
                  onClick={() => {
                    setClearApiKey(true)
                    setApiKey('')
                  }}
                  className="text-xs text-destructive hover:underline"
                >
                  Clear saved key
                </button>
              )}
            </div>
            <div className="relative">
              <Input
                id="blog-ai-key"
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => {
                  setClearApiKey(false)
                  setApiKey(e.target.value)
                }}
                placeholder={hasApiKey ? SECRET_MASK : 'sk-...'}
                autoComplete="off"
                className="pr-20 font-mono"
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowKey((prev) => !prev)}
                className="absolute right-1 top-1 h-7 px-2 text-xs text-muted-foreground"
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
              >
                {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </Button>
            </div>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Encrypted with AES-256-GCM at rest per organization and masked on all client reads.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="blog-ai-keywords">Daily Topic Keywords (Optional)</Label>
            <Input
              id="blog-ai-keywords"
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="logbook servicing, ATO GST invoices, 4WD suspension, fleet maintenance, DVI"
            />
            <p className="text-xs text-muted-foreground">
              Optional comma-separated workshop services or focus themes to guide generated
              articles.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={handleGenerateNow}
              disabled={isGenerating || isSaving || isDemo || (!hasApiKey && !apiKey.trim())}
            >
              {isGenerating ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="mr-2 h-4 w-4" />
              )}
              Generate &amp; publish now
            </Button>

            <SaveButton>
              <Button
                type="button"
                disabled={isSaving}
                onClick={submitSave}
                className="bg-brand text-brand-foreground hover:bg-brand/90"
              >
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Settings
              </Button>
            </SaveButton>
          </div>

          {lastPublishedSlug && (
            <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm">
              <span>New article published live to your workshop blog.</span>
              <Link
                href={`/blog/${lastPublishedSlug}`}
                target="_blank"
                className="inline-flex items-center gap-1 font-medium text-brand-text hover:underline"
              >
                View article
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </section>
      </ReadOnlyWrapper>
    </div>
  )
}
