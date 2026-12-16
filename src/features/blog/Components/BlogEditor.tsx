'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { toast } from 'sonner'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import LinkExtension from '@tiptap/extension-link'
import Underline from '@tiptap/extension-underline'
import Placeholder from '@tiptap/extension-placeholder'

import { AppCard } from '@/components/app-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  ArrowLeft,
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Code,
  Link2,
  Minus,
  Undo2,
  Redo2,
  Save,
  Send,
  Eye,
  Edit3,
  Sparkles,
  Loader2,
  CheckCircle2,
  Clock,
} from 'lucide-react'
import { saveBlogPost, generateDraftTopicHook } from '../Actions/blogActions'

interface BlogEditorProps {
  initialData?: {
    id: string
    title: string
    slug: string
    description: string | null
    content: string
    coverImage: string | null
    author: string
    status: string
    scheduledFor: Date | null
    publishedAt: Date | null
    categoryId: string | null
    tags: { id: string; name: string }[]
  } | null
  categories?: { id: string; name: string }[]
}

function toLocalDateTimeInput(value: Date | string | null | undefined): string {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function BlogEditor({ initialData, categories = [] }: BlogEditorProps) {
  const router = useRouter()
  const [title, setTitle] = React.useState(initialData?.title || '')
  const [slug, setSlug] = React.useState(initialData?.slug || '')
  const [description, setDescription] = React.useState(initialData?.description || '')
  const [coverImage, setCoverImage] = React.useState(initialData?.coverImage || '')
  const [author, setAuthor] = React.useState(initialData?.author || 'WRMS Pro Team')
  const [categoryId, setCategoryId] = React.useState<string>(initialData?.categoryId || 'none')
  const [tagInput, setTagInput] = React.useState(
    initialData?.tags?.map((t) => t.name).join(', ') || ''
  )
  const [status, setStatus] = React.useState<string>(initialData?.status || 'draft')
  const [scheduledFor, setScheduledFor] = React.useState<string>(
    toLocalDateTimeInput(initialData?.scheduledFor)
  )
  const [previewMode, setPreviewMode] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [generating, setGenerating] = React.useState(false)
  const [lastSaved, setLastSaved] = React.useState<Date | null>(null)

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Underline,
      LinkExtension.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: 'text-brand underline underline-offset-4',
        },
      }),
      Placeholder.configure({
        placeholder: 'Write your workshop article or guide here...',
      }),
    ],
    content: initialData?.content || '',
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class:
          'min-h-[350px] p-4 text-base focus:outline-none prose dark:prose-invert max-w-none leading-relaxed',
      },
    },
  })

  // Auto-slug generator when title changes (if slug is untouched or matches previous title slug)
  const handleTitleChange = (val: string) => {
    setTitle(val)
    if (!initialData || !slug || slug === initialData.slug) {
      const generated = val
        .toLowerCase()
        .trim()
        .replace(/[^\w\s-]/g, '')
        .replace(/[\s_-]+/g, '-')
      setSlug(generated)
    }
  }

  const handleSave = async (overrideStatus?: string) => {
    if (!title.trim()) {
      toast.error('Article title is required')
      return
    }

    const contentHtml = editor?.getHTML() || ''
    if (!contentHtml.trim() || contentHtml === '<p></p>') {
      toast.error('Article content cannot be empty')
      return
    }

    const targetStatus = (overrideStatus || status) as
      | 'draft'
      | 'scheduled'
      | 'published'
      | 'archived'

    if (targetStatus === 'scheduled' && !scheduledFor) {
      toast.error('Please pick a date and time for a scheduled article')
      return
    }

    setSaving(true)

    const tags = tagInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)

    try {
      const res = await saveBlogPost({
        id: initialData?.id,
        title: title.trim(),
        slug: slug.trim(),
        description: description.trim(),
        content: contentHtml,
        coverImage: coverImage.trim() || undefined,
        author: author.trim(),
        status: targetStatus,
        scheduledFor: targetStatus === 'scheduled' && scheduledFor ? new Date(scheduledFor) : null,
        categoryId: categoryId === 'none' ? null : categoryId,
        tagNames: tags,
      })

      if (res?.success && res.data) {
        setLastSaved(new Date())
        setStatus(targetStatus)
        toast.success(
          targetStatus === 'published'
            ? 'Article published successfully'
            : targetStatus === 'scheduled'
              ? 'Article scheduled for publication'
              : 'Draft saved'
        )

        if (!initialData?.id && res.data.id) {
          router.replace(`/admin/blog/edit/${res.data.id}`)
        } else {
          router.refresh()
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save blog post'
      toast.error(msg)
    } finally {
      setSaving(false)
    }
  }

  const handleQuickDraftHook = async (topicType: string) => {
    setGenerating(true)
    try {
      const res = await generateDraftTopicHook(topicType)
      if (res?.success && res.data?.topic) {
        const topic = res.data.topic
        setTitle(topic.title)
        handleTitleChange(topic.title)
        setDescription(topic.excerpt)
        setTagInput(topic.tags.join(', '))
        editor?.commands.setContent(topic.content)
        toast.success('Generated article outline from template')
      }
    } catch {
      toast.error('Failed to generate draft')
    } finally {
      setGenerating(false)
    }
  }

  const handleGenerateDraft = async () => {
    setGenerating(true)
    try {
      const storedKey =
        typeof window !== 'undefined' ? localStorage.getItem('wrmspro-llm-api-key') : ''
      const topicType =
        title.toLowerCase().includes('acl') || title.toLowerCase().includes('warranty')
          ? 'statutory-warranty'
          : 'service-reminder'
      const res = await generateDraftTopicHook(topicType)
      if (res?.success && res.data?.topic) {
        const topic = res.data.topic
        if (!title.trim()) {
          setTitle(topic.title)
          handleTitleChange(topic.title)
        }
        if (!description.trim()) setDescription(topic.excerpt)
        if (!tagInput.trim()) setTagInput(topic.tags.join(', '))
        editor?.commands.setContent(topic.content)
        toast.success(
          storedKey
            ? 'Generated article draft using configured LLM key'
            : 'Generated draft outline from automotive template'
        )
      }
    } catch {
      toast.error('Failed to generate draft')
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Header Navigation & Controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" asChild>
            <Link href="/admin/blog">
              <ArrowLeft className="mr-1.5 size-4" />
              Back to Articles
            </Link>
          </Button>
          <div className="h-4 w-px bg-border" />
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            {lastSaved ? (
              <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="size-3.5" />
                Saved at {lastSaved.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            ) : initialData ? (
              <span className="text-xs">Editing post</span>
            ) : (
              <span className="text-xs">New draft</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* AI / Template Quick Generator */}
          <Button
            variant="outline"
            size="sm"
            onClick={handleGenerateDraft}
            disabled={generating || saving}
            className="text-xs border-brand/40 bg-brand/5 text-foreground hover:bg-brand/10 font-medium"
          >
            {generating ? (
              <Loader2 className="mr-1.5 size-3.5 animate-spin" />
            ) : (
              <Sparkles className="mr-1.5 size-3.5 text-brand" />
            )}
            Generate Draft
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => handleQuickDraftHook('service-reminder')}
            disabled={generating || saving}
            className="text-xs"
          >
            {generating ? (
              <Loader2 className="mr-1.5 size-3.5 animate-spin" />
            ) : (
              <Sparkles className="mr-1.5 size-3.5 text-amber-500" />
            )}
            Service Outline
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => handleQuickDraftHook('statutory-warranty')}
            disabled={generating || saving}
            className="text-xs"
          >
            <Sparkles className="mr-1.5 size-3.5 text-blue-500" />
            ACL Warranty Outline
          </Button>

          <Button
            variant={previewMode ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setPreviewMode(!previewMode)}
          >
            {previewMode ? <Edit3 className="mr-1.5 size-4" /> : <Eye className="mr-1.5 size-4" />}
            {previewMode ? 'Edit Mode' : 'Live Preview'}
          </Button>

          <Button variant="outline" size="sm" onClick={() => handleSave('draft')} disabled={saving}>
            {saving ? (
              <Loader2 className="mr-1.5 size-4 animate-spin" />
            ) : (
              <Save className="mr-1.5 size-4" />
            )}
            Save Draft
          </Button>

          <Button
            size="sm"
            onClick={() => handleSave(status === 'scheduled' ? 'scheduled' : 'published')}
            disabled={saving}
            className="bg-brand text-brand-foreground hover:bg-brand/90"
          >
            {saving ? (
              <Loader2 className="mr-1.5 size-4 animate-spin" />
            ) : (
              <Send className="mr-1.5 size-4" />
            )}
            {status === 'scheduled' ? 'Schedule Post' : 'Publish Article'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main Editor Column (2/3 width) */}
        <div className="space-y-6 lg:col-span-2">
          {previewMode ? (
            <AppCard title="Article Preview" icon={Eye}>
              <div className="max-w-none space-y-4">
                <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
                  {title || 'Untitled Article'}
                </h1>
                {description && <p className="text-lg text-muted-foreground">{description}</p>}
                <div className="flex items-center gap-2 text-xs text-muted-foreground border-y py-2">
                  <span>By {author}</span>
                  <span>·</span>
                  <span>
                    {new Date().toLocaleDateString('en-AU', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </span>
                </div>
                {coverImage && (
                  <div className="overflow-hidden rounded-xl border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={coverImage} alt={title} className="w-full max-h-96 object-cover" />
                  </div>
                )}
                <div
                  className="prose dark:prose-invert max-w-none pt-4 leading-relaxed"
                  dangerouslySetInnerHTML={{ __html: editor?.getHTML() || '' }}
                />
              </div>
            </AppCard>
          ) : (
            <div className="space-y-4">
              {/* Title & Excerpt */}
              <div className="space-y-3 rounded-2xl border bg-card p-5">
                <div className="space-y-1.5">
                  <Label htmlFor="post-title" className="text-sm font-semibold">
                    Article Title
                  </Label>
                  <Input
                    id="post-title"
                    placeholder="e.g. 5 Common Signs of Brake Pad Wear Australian Motorists Must Know"
                    value={title}
                    onChange={(e) => handleTitleChange(e.target.value)}
                    className="text-lg font-medium"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="post-description" className="text-xs text-muted-foreground">
                    Short Excerpt / Meta Description (SEO)
                  </Label>
                  <Textarea
                    id="post-description"
                    placeholder="Brief 1-2 sentence summary for search engines and social cards..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={2}
                    className="text-sm"
                  />
                </div>
              </div>

              {/* Rich-Text TipTap Editor with Toolbar */}
              <div className="overflow-hidden rounded-2xl border bg-card">
                {/* Editor Toolbar */}
                <div className="flex flex-wrap items-center gap-1 border-b bg-muted/40 p-2">
                  <Button
                    type="button"
                    variant={editor?.isActive('bold') ? 'secondary' : 'ghost'}
                    size="sm"
                    className="size-8 p-0"
                    onClick={() => editor?.chain().focus().toggleBold().run()}
                    title="Bold (Ctrl+B)"
                  >
                    <Bold className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant={editor?.isActive('italic') ? 'secondary' : 'ghost'}
                    size="sm"
                    className="size-8 p-0"
                    onClick={() => editor?.chain().focus().toggleItalic().run()}
                    title="Italic (Ctrl+I)"
                  >
                    <Italic className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant={editor?.isActive('underline') ? 'secondary' : 'ghost'}
                    size="sm"
                    className="size-8 p-0"
                    onClick={() => editor?.chain().focus().toggleUnderline().run()}
                    title="Underline (Ctrl+U)"
                  >
                    <UnderlineIcon className="size-4" />
                  </Button>

                  <div className="mx-1 h-4 w-px bg-border" />

                  <Button
                    type="button"
                    variant={editor?.isActive('heading', { level: 1 }) ? 'secondary' : 'ghost'}
                    size="sm"
                    className="size-8 p-0"
                    onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
                    title="Heading 1"
                  >
                    <Heading1 className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant={editor?.isActive('heading', { level: 2 }) ? 'secondary' : 'ghost'}
                    size="sm"
                    className="size-8 p-0"
                    onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
                    title="Heading 2"
                  >
                    <Heading2 className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant={editor?.isActive('heading', { level: 3 }) ? 'secondary' : 'ghost'}
                    size="sm"
                    className="size-8 p-0"
                    onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
                    title="Heading 3"
                  >
                    <Heading3 className="size-4" />
                  </Button>

                  <div className="mx-1 h-4 w-px bg-border" />

                  <Button
                    type="button"
                    variant={editor?.isActive('bulletList') ? 'secondary' : 'ghost'}
                    size="sm"
                    className="size-8 p-0"
                    onClick={() => editor?.chain().focus().toggleBulletList().run()}
                    title="Bullet List"
                  >
                    <List className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant={editor?.isActive('orderedList') ? 'secondary' : 'ghost'}
                    size="sm"
                    className="size-8 p-0"
                    onClick={() => editor?.chain().focus().toggleOrderedList().run()}
                    title="Numbered List"
                  >
                    <ListOrdered className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant={editor?.isActive('blockquote') ? 'secondary' : 'ghost'}
                    size="sm"
                    className="size-8 p-0"
                    onClick={() => editor?.chain().focus().toggleBlockquote().run()}
                    title="Blockquote"
                  >
                    <Quote className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant={editor?.isActive('codeBlock') ? 'secondary' : 'ghost'}
                    size="sm"
                    className="size-8 p-0"
                    onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
                    title="Code Block"
                  >
                    <Code className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="size-8 p-0"
                    onClick={() => {
                      const url = window.prompt('Enter link URL (https://...):')
                      if (url) {
                        editor?.chain().focus().setLink({ href: url }).run()
                      }
                    }}
                    title="Insert Link"
                  >
                    <Link2 className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="size-8 p-0"
                    onClick={() => editor?.chain().focus().setHorizontalRule().run()}
                    title="Horizontal Rule"
                  >
                    <Minus className="size-4" />
                  </Button>

                  <div className="ml-auto flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="size-8 p-0"
                      onClick={() => editor?.chain().focus().undo().run()}
                      title="Undo (Ctrl+Z)"
                    >
                      <Undo2 className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="size-8 p-0"
                      onClick={() => editor?.chain().focus().redo().run()}
                      title="Redo (Ctrl+Y)"
                    >
                      <Redo2 className="size-4" />
                    </Button>
                  </div>
                </div>

                {/* Editor Content Area */}
                <EditorContent editor={editor} />
              </div>
            </div>
          )}
        </div>

        {/* Sidebar Settings & Metadata (1/3 width) */}
        <div className="space-y-5">
          {/* Publication Status Card */}
          <div className="space-y-4 rounded-2xl border bg-card p-5">
            <h3 className="text-sm font-semibold">Publishing & Status</h3>

            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v)}>
                <SelectTrigger aria-label="Publication status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="scheduled">Scheduled</SelectItem>
                  <SelectItem value="published">Published</SelectItem>
                  <SelectItem value="archived">Archived</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {status === 'scheduled' && (
              <div className="space-y-2 rounded-xl border border-blue-500/30 bg-blue-50/50 p-3 dark:bg-blue-950/20">
                <Label
                  htmlFor="post-scheduled-time"
                  className="flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300"
                >
                  <Clock className="size-3.5" />
                  Auto-publish Time (AEST/Local)
                </Label>
                <Input
                  id="post-scheduled-time"
                  type="datetime-local"
                  aria-label="Auto-publish Time"
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                  className="bg-background text-xs"
                />
                <p className="text-[11px] text-muted-foreground">
                  The article will automatically switch to Published when this timestamp passes.
                </p>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="post-author" className="text-xs text-muted-foreground">
                Author Name
              </Label>
              <Input
                id="post-author"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="WRMS Pro Team"
                className="text-sm"
              />
            </div>
          </div>

          {/* Taxonomies & Media */}
          <div className="space-y-4 rounded-2xl border bg-card p-5">
            <h3 className="text-sm font-semibold">Taxonomies & Media</h3>

            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Category</Label>
              <Select value={categoryId} onValueChange={(v) => setCategoryId(v)}>
                <SelectTrigger aria-label="Select Category">
                  <SelectValue placeholder="Select Category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Uncategorized</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="post-tags" className="text-xs text-muted-foreground">
                Tags (comma separated)
              </Label>
              <Input
                id="post-tags"
                placeholder="Brakes, Logbook, Diagnostics, ACL"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                className="text-sm"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="post-cover" className="text-xs text-muted-foreground">
                Cover Image URL
              </Label>
              <Input
                id="post-cover"
                placeholder="https://... or /wrms_app_logo.png"
                value={coverImage}
                onChange={(e) => setCoverImage(e.target.value)}
                className="text-sm"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="post-slug" className="text-xs text-muted-foreground">
                URL Slug
              </Label>
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <span>/blog/</span>
                <Input
                  id="post-slug"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
