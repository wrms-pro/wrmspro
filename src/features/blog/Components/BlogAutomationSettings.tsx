'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react'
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
import { SECRET_MASK } from '@/lib/secret-settings'
import { BLOG_AI_PROVIDERS, type BlogAiProvider } from '@/features/blog/Schema/blogAutomationSchema'
import {
  clearBlogAutomationApiKey,
  generateAndPublishBlogPostNow,
  previewAiBlogPost,
  retryFailedBlogAutomationJob,
  saveBlogAutomationSettings,
  type BlogAutomationSettingsView,
} from '@/features/blog/Actions/blogAutomationActions'
import type { DailyBlogTopic } from '@/features/blog/Lib/dailyBlogQueue'
import { sanitizeHtml } from '@/features/blog/Lib/sanitizeHtml'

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
  const [isPreviewing, setIsPreviewing] = useState(false)
  const [isRetrying, setIsRetrying] = useState(false)

  const [provider, setProvider] = useState<BlogAiProvider>(initial.provider)
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl)
  const [apiKey, setApiKey] = useState(initial.apiKey)
  const [hasApiKey, setHasApiKey] = useState(initial.hasApiKey)
  const [clearApiKey, setClearApiKey] = useState(false)
  const [showKey, setShowKey] = useState(false)
  const [model, setModel] = useState(initial.model)
  const [autoPublish, setAutoPublish] = useState(initial.autoPublish)
  const [keywords, setKeywords] = useState(initial.keywords)
  const [previewArticle, setPreviewArticle] = useState<DailyBlogTopic | null>(null)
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

  const handleClearKeyImmediately = async () => {
    setClearApiKey(true)
    setApiKey('')
    const res = await clearBlogAutomationApiKey()
    if (res.success) {
      setHasApiKey(false)
      setClearApiKey(false)
      toast.success('Saved API key cleared.')
      router.refresh()
    } else {
      toast.error(res.error || 'Could not clear API key.')
    }
  }

  const handlePreview = async () => {
    setIsPreviewing(true)
    try {
      const res = await previewAiBlogPost()
      if (res.success && res.data) {
        setPreviewArticle(res.data)
        toast.success('Generated article preview. Review below before publishing.')
      } else {
        toast.error(res.error || 'Failed to generate preview.', {
          action: { label: 'Retry', onClick: () => void handlePreview() },
        })
      }
    } catch {
      toast.error('Failed to generate preview.', {
        action: { label: 'Retry', onClick: () => void handlePreview() },
      })
    } finally {
      setIsPreviewing(false)
    }
  }

  const handleGenerateNow = async () => {
    setIsGenerating(true)
    try {
      const res = await generateAndPublishBlogPostNow('manual')
      if (res.success && res.data?.slug) {
        setLastPublishedSlug(res.data.slug)
        setPreviewArticle(null)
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

  const handleRetryFailed = async () => {
    setIsRetrying(true)
    try {
      const res = await retryFailedBlogAutomationJob()
      if (res.success && res.data?.slug) {
        setLastPublishedSlug(res.data.slug)
        toast.success(`Retry succeeded: published "${res.data.title || res.data.slug}"`)
        router.refresh()
      } else {
        toast.error(res.error || 'Retry job failed.')
      }
    } catch {
      toast.error('Retry job failed.')
    } finally {
      setIsRetrying(false)
    }
  }

  const failedRuns = initial.history.filter((h) => h.status === 'failed')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Sparkles className="h-5 w-5 text-brand-text" />
            AI Blog Automation
          </h2>
          <p className="text-sm text-muted-foreground">
            Admin-only configuration for daily Australian workshop blog publishing at 06:00
            Australia/Sydney.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={hasApiKey ? 'default' : 'secondary'}>
            {hasApiKey ? 'Encrypted Key Saved' : 'No API Key Configured'}
          </Badge>
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/blog">Back to Articles</Link>
          </Button>
        </div>
      </div>

      {isDemo && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-300">
          Automated AI blog publishing is disabled in demo environments so external AI charges are
          never triggered.
        </div>
      )}

      {failedRuns.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm">
          <div className="flex items-center gap-2 text-destructive-text">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              Last failed run ({failedRuns[0].sydneyDate}):{' '}
              {failedRuns[0].reason || 'Unknown error'}
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRetryFailed}
            disabled={isRetrying || isDemo}
          >
            {isRetrying ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            )}
            Retry Failed Job
          </Button>
        </div>
      )}

      <section className="space-y-6 rounded-2xl border bg-card p-6">
        <div className="flex items-center justify-between gap-4 rounded-xl border bg-muted/30 p-4">
          <div className="space-y-0.5">
            <Label htmlFor="blog-auto-publish" className="text-sm font-medium">
              Auto-publish 1 post/day (06:00 Australia/Sydney)
            </Label>
            <p className="text-xs text-muted-foreground">
              When enabled and an API key is configured, the daily scheduler publishes one
              Australian workshop, GST, fleet, or DVI article per day with duplicate protection.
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
                onClick={handleClearKeyImmediately}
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
            Encrypted with AES-256-GCM at rest per admin tenant and masked on all client reads.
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
            Optional comma-separated Australian workshop themes to guide generated articles.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handlePreview}
              disabled={isPreviewing || isGenerating || isSaving || isDemo || !hasApiKey}
            >
              {isPreviewing ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Eye className="mr-2 h-4 w-4" />
              )}
              Preview article
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={handleGenerateNow}
              disabled={isGenerating || isPreviewing || isSaving || isDemo || !hasApiKey}
            >
              {isGenerating ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="mr-2 h-4 w-4" />
              )}
              Generate &amp; publish now
            </Button>
          </div>

          <Button
            type="button"
            disabled={isSaving}
            onClick={submitSave}
            className="bg-brand text-brand-foreground hover:bg-brand/90"
          >
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save Settings
          </Button>
        </div>

        {lastPublishedSlug && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm">
            <span>New article published live to the WRMS Pro blog.</span>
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

      {previewArticle && (
        <section className="space-y-4 rounded-2xl border border-brand/30 bg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <div>
              <Badge variant="outline">Draft Preview (Not Published)</Badge>
              <h3 className="mt-2 text-xl font-bold">{previewArticle.title}</h3>
              <p className="text-sm text-muted-foreground">{previewArticle.description}</p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={handleGenerateNow}
              disabled={isGenerating || isDemo}
            >
              Publish Article
            </Button>
          </div>
          <div
            className="prose prose-sm dark:prose-invert max-w-none"
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(previewArticle.content) }}
          />
        </section>
      )}

      <section className="space-y-4 rounded-2xl border bg-card p-6">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <History className="h-4 w-4 text-muted-foreground" />
            Publishing History &amp; Execution Logs (Australia/Sydney)
          </h3>
          <span className="text-xs text-muted-foreground">Latest 20 runs</span>
        </div>

        {initial.history.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No automated blog runs recorded yet. Runs appear here after the 06:00 Australia/Sydney
            schedule or manual publish.
          </p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {initial.history.map((run) => (
              <li key={run.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="flex items-center gap-2.5">
                  {run.status === 'published' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : run.status === 'failed' ? (
                    <AlertTriangle className="h-4 w-4 text-destructive" />
                  ) : (
                    <Clock className="h-4 w-4 text-muted-foreground" />
                  )}
                  <div>
                    <p className="font-medium">
                      {run.title || run.slug || run.reason || `Run (${run.status})`}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {run.sydneyDate} · Trigger: {run.trigger}
                      {run.reason && run.status === 'failed' ? ` · ${run.reason}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      run.status === 'published'
                        ? 'default'
                        : run.status === 'failed'
                          ? 'destructive'
                          : 'secondary'
                    }
                  >
                    {run.status}
                  </Badge>
                  {run.slug && run.status === 'published' && (
                    <Link
                      href={`/blog/${run.slug}`}
                      target="_blank"
                      className="text-xs font-medium text-brand-text hover:underline"
                    >
                      View
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
