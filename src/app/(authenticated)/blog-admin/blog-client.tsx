'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { AppCard } from '@/components/app-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Plus,
  Search,
  MoreVertical,
  Edit,
  Trash2,
  Send,
  CheckCircle2,
  Clock,
  FileText,
  Sparkles,
  RefreshCw,
  ExternalLink,
  Layers,
  ArrowUpRight,
} from 'lucide-react'
import {
  publishBlogPost,
  deleteBlogPost,
  processScheduledPosts,
  type BlogPostListItem,
} from '@/features/blog/Actions/blogActions'

interface BlogClientProps {
  initialPosts: BlogPostListItem[]
  counts: {
    all: number
    published: number
    scheduled: number
    draft: number
    archived: number
  }
}

export function BlogClient({ initialPosts, counts }: BlogClientProps) {
  const router = useRouter()
  const [activeTab, setActiveTab] = React.useState<string>('all')
  const [search, setSearch] = React.useState<string>('')
  const [isProcessingCron, setIsProcessingCron] = React.useState(false)
  const [llmApiKey, setLlmApiKey] = React.useState('')
  const [showKey, setShowKey] = React.useState(false)

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('wrmspro-llm-api-key') || ''
      setLlmApiKey(stored)
    }
  }, [])

  const handleSaveLlmKey = () => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('wrmspro-llm-api-key', llmApiKey.trim())
      toast.success('LLM API key saved for blog automation')
    }
  }

  const filteredPosts = initialPosts.filter((p) => {
    if (activeTab === 'published' && p.status !== 'published') return false
    if (activeTab === 'scheduled' && p.status !== 'scheduled') return false
    if (activeTab === 'draft' && p.status !== 'draft') return false
    if (activeTab === 'archived' && p.status !== 'archived') return false

    if (search.trim()) {
      const q = search.toLowerCase()
      const inTitle = p.title.toLowerCase().includes(q)
      const inAuthor = p.author.toLowerCase().includes(q)
      const inDesc = p.description?.toLowerCase().includes(q) || false
      const inTags = p.tags.some((t) => t.name.toLowerCase().includes(q))
      if (!inTitle && !inAuthor && !inDesc && !inTags) return false
    }

    return true
  })

  const handleTogglePublish = async (id: string, currentStatus: string) => {
    try {
      const isPublished = currentStatus === 'published'
      const res = await publishBlogPost(id, !isPublished)
      if (res?.success) {
        toast.success(isPublished ? 'Article reverted to draft' : 'Article published live')
        router.refresh()
      }
    } catch {
      toast.error('Failed to change publish status')
    }
  }

  const handleDelete = async (id: string, title: string) => {
    if (!window.confirm(`Are you sure you want to delete "${title}"?`)) return
    try {
      const res = await deleteBlogPost(id)
      if (res?.success) {
        toast.success('Article deleted')
        router.refresh()
      }
    } catch {
      toast.error('Failed to delete article')
    }
  }

  const handleRunScheduledCron = async () => {
    setIsProcessingCron(true)
    try {
      const res = await processScheduledPosts()
      if (res.publishedCount > 0) {
        toast.success(`Published ${res.publishedCount} scheduled post(s)`)
      } else {
        toast.info('No scheduled posts were due for publication')
      }
      router.refresh()
    } catch {
      toast.error('Failed to run scheduled publish worker')
    } finally {
      setIsProcessingCron(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Blog & Content Marketing</h1>
          <p className="text-sm text-muted-foreground">
            Publish automotive guides, maintenance tips, and statutory warranty articles to attract
            Australian vehicle owners.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/blog/rss.xml" target="_blank" className="gap-1.5 text-xs">
              <ExternalLink className="size-3.5" />
              Public RSS
            </Link>
          </Button>
          <Button
            size="sm"
            asChild
            className="gap-1.5 bg-brand text-brand-foreground hover:bg-brand/90"
          >
            <Link href="/admin/blog/edit/new">
              <Plus className="size-4" />
              New Article
            </Link>
          </Button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div
          onClick={() => setActiveTab('all')}
          className={`cursor-pointer rounded-2xl border p-4 transition-all ${
            activeTab === 'all'
              ? 'border-brand bg-brand/5 ring-1 ring-brand'
              : 'bg-card hover:border-border/80'
          }`}
        >
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">All Articles</span>
            <FileText className="size-4" />
          </div>
          <div className="mt-2 text-2xl font-bold">{counts.all}</div>
        </div>

        <div
          onClick={() => setActiveTab('published')}
          className={`cursor-pointer rounded-2xl border p-4 transition-all ${
            activeTab === 'published'
              ? 'border-emerald-500 bg-emerald-50/20 ring-1 ring-emerald-500'
              : 'bg-card hover:border-border/80'
          }`}
        >
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Published</span>
            <CheckCircle2 className="size-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {counts.published}
          </div>
        </div>

        <div
          onClick={() => setActiveTab('scheduled')}
          className={`cursor-pointer rounded-2xl border p-4 transition-all ${
            activeTab === 'scheduled'
              ? 'border-blue-500 bg-blue-50/20 ring-1 ring-blue-500'
              : 'bg-card hover:border-border/80'
          }`}
        >
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Scheduled</span>
            <Clock className="size-4 text-blue-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-blue-600 dark:text-blue-400">
            {counts.scheduled}
          </div>
        </div>

        <div
          onClick={() => setActiveTab('draft')}
          className={`cursor-pointer rounded-2xl border p-4 transition-all ${
            activeTab === 'draft'
              ? 'border-amber-500 bg-amber-50/20 ring-1 ring-amber-500'
              : 'bg-card hover:border-border/80'
          }`}
        >
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Drafts</span>
            <Layers className="size-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-600 dark:text-amber-400">
            {counts.draft}
          </div>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border bg-muted/40 p-1">
          <Button
            variant={activeTab === 'all' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('all')}
            className="text-xs font-medium"
          >
            All ({counts.all})
          </Button>
          <Button
            variant={activeTab === 'published' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('published')}
            className="text-xs font-medium"
          >
            Published ({counts.published})
          </Button>
          <Button
            variant={activeTab === 'scheduled' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('scheduled')}
            className="text-xs font-medium"
          >
            Scheduled ({counts.scheduled})
          </Button>
          <Button
            variant={activeTab === 'draft' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('draft')}
            className="text-xs font-medium"
          >
            Drafts ({counts.draft})
          </Button>
          <Button
            variant={activeTab === 'automation' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('automation')}
            className="text-xs font-medium"
          >
            <Sparkles className="mr-1 size-3 text-brand" />
            Automation
          </Button>
        </div>

        {activeTab !== 'automation' && (
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input
              placeholder="Search articles, tags..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 text-xs"
            />
          </div>
        )}
      </div>

      {/* View: Automation Tab */}
      {activeTab === 'automation' ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <AppCard title="Scheduled Auto-Publishing Queue" icon={Clock}>
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Articles with status &apos;Scheduled&apos; publish automatically when their
                timestamp is reached.
              </p>
              <div className="rounded-xl border bg-muted/30 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Auto-Publish Worker</span>
                  <Badge
                    variant="outline"
                    className="border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                  >
                    Active
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Polled periodically via background cron endpoint:{' '}
                  <code>/api/cron/publish-blog</code>
                </p>
                <div className="mt-3">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleRunScheduledCron}
                    disabled={isProcessingCron}
                    className="text-xs"
                  >
                    <RefreshCw
                      className={`mr-1.5 size-3.5 ${isProcessingCron ? 'animate-spin' : ''}`}
                    />
                    Check & Trigger Queue Now
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase text-muted-foreground">
                  Upcoming Posts
                </h4>
                {initialPosts.filter((p) => p.status === 'scheduled').length === 0 ? (
                  <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                    No articles currently scheduled in the queue.
                  </p>
                ) : (
                  initialPosts
                    .filter((p) => p.status === 'scheduled')
                    .map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-lg border bg-card p-3"
                      >
                        <div>
                          <div className="text-sm font-medium">{p.title}</div>
                          <div className="text-xs text-muted-foreground">
                            Scheduled for:{' '}
                            {p.scheduledFor
                              ? new Date(p.scheduledFor).toLocaleString('en-AU', {
                                  dateStyle: 'medium',
                                  timeStyle: 'short',
                                })
                              : 'Pending'}
                          </div>
                        </div>
                        <Button variant="ghost" size="sm" asChild>
                          <Link href={`/admin/blog/edit/${p.id}`}>Edit</Link>
                        </Button>
                      </div>
                    ))
                )}
              </div>
            </div>
          </AppCard>

          <AppCard title="Content Draft Generation Hook" icon={Sparkles}>
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Provider-agnostic hook point for auto-generating topic drafts based on Australian
                automotive seasonal maintenance and consumer law.
              </p>

              <div className="space-y-3">
                <div className="rounded-xl border p-3 hover:border-brand/40">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">10,000km Logbook Service Guide</span>
                    <Badge variant="secondary" className="text-[10px]">
                      Service Reminder
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Prepares a high-converting explanation of why regular logbook servicing
                    preserves resale value.
                  </p>
                  <Button size="sm" variant="ghost" asChild className="mt-2 text-xs text-brand">
                    <Link href="/admin/blog/edit/new?template=service-reminder">
                      Generate This Outline <ArrowUpRight className="ml-1 size-3" />
                    </Link>
                  </Button>
                </div>

                <div className="rounded-xl border p-3 hover:border-brand/40">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">
                      ACL Statutory Warranties Explained
                    </span>
                    <Badge variant="secondary" className="text-[10px]">
                      Legal / Compliance
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Informs customers of their statutory rights under Australian Consumer Law and
                    dispels dealership servicing myths.
                  </p>
                  <Button size="sm" variant="ghost" asChild className="mt-2 text-xs text-brand">
                    <Link href="/admin/blog/edit/new?template=statutory-warranty">
                      Generate This Outline <ArrowUpRight className="ml-1 size-3" />
                    </Link>
                  </Button>
                </div>
              </div>
            </div>
          </AppCard>
        </div>
      ) : (
        /* View: Articles Table */
        <div className="overflow-hidden rounded-2xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[45%]">Article</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Author</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredPosts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-32 text-center text-sm text-muted-foreground">
                    No articles found matching criteria.
                  </TableCell>
                </TableRow>
              ) : (
                filteredPosts.map((post) => (
                  <TableRow key={post.id}>
                    <TableCell>
                      <div className="space-y-1">
                        <Link
                          href={`/admin/blog/edit/${post.id}`}
                          className="font-semibold text-foreground hover:text-brand hover:underline"
                        >
                          {post.title}
                        </Link>
                        {post.description && (
                          <p className="line-clamp-1 text-xs text-muted-foreground">
                            {post.description}
                          </p>
                        )}
                        {post.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {post.tags.map((t) => (
                              <span
                                key={t.id}
                                className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                              >
                                #{t.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      {post.status === 'published' ? (
                        <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 hover:bg-emerald-500/10">
                          Published
                        </Badge>
                      ) : post.status === 'scheduled' ? (
                        <Badge className="bg-blue-500/10 text-blue-600 border-blue-500/20 hover:bg-blue-500/10">
                          Scheduled
                        </Badge>
                      ) : (
                        <Badge variant="secondary">Draft</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{post.author}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {post.category?.name || '—'}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(post.updatedAt).toLocaleDateString('en-AU', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="size-8 p-0"
                            aria-label="Open post actions menu"
                          >
                            <MoreVertical className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem asChild>
                            <Link href={`/admin/blog/edit/${post.id}`} className="gap-2">
                              <Edit className="size-4" />
                              Edit Article
                            </Link>
                          </DropdownMenuItem>
                          {post.status === 'published' && (
                            <DropdownMenuItem asChild>
                              <Link href={`/blog/${post.slug}`} target="_blank" className="gap-2">
                                <ExternalLink className="size-4" />
                                View Live Post
                              </Link>
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem
                            onClick={() => handleTogglePublish(post.id, post.status)}
                            className="gap-2"
                          >
                            <Send className="size-4" />
                            {post.status === 'published'
                              ? 'Unpublish to Draft'
                              : 'Publish Immediately'}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => handleDelete(post.id, post.title)}
                            className="gap-2 text-destructive focus:text-destructive"
                          >
                            <Trash2 className="size-4" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Blog Automation & AI Settings Section */}
      <AppCard
        id="blog-automation"
        icon={Sparkles}
        title="Blog Automation & AI Drafts"
        description="Configure external AI models for auto-generating workshop guides and marketing articles."
      >
        <div className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5">
              <label htmlFor="llm-api-key" className="text-sm font-medium">
                LLM API Key
              </label>
              <div className="relative">
                <Input
                  id="llm-api-key"
                  type={showKey ? 'text' : 'password'}
                  placeholder="sk-..."
                  value={llmApiKey}
                  onChange={(e) => setLlmApiKey(e.target.value)}
                  className="font-mono pr-20"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowKey(!showKey)}
                  className="absolute right-1 top-1 h-7 text-xs text-muted-foreground"
                >
                  {showKey ? 'Hide' : 'Show'}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Your key is stored in your local browser vault (key: wrmspro-llm-api-key) and used
                to generate outlines in the editor.
              </p>
            </div>
            <Button
              type="button"
              onClick={handleSaveLlmKey}
              className="bg-brand text-brand-foreground hover:bg-brand/90"
            >
              Save Key
            </Button>
          </div>

          <div className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <span
                className={`inline-block size-2 rounded-full ${llmApiKey ? 'bg-emerald-500' : 'bg-amber-500'}`}
              />
              <span>
                {llmApiKey
                  ? 'Automation Key Configured'
                  : 'No Key Set — Using Built-In Automotive Templates'}
              </span>
            </div>
            <span>Auto-Draft Version: 2.1 (Australian Mechanics Edition)</span>
          </div>
        </div>
      </AppCard>
    </div>
  )
}
