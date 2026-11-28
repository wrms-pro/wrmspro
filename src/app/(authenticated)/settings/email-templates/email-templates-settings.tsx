'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Eye,
  FileText,
  Loader2,
  Mail,
  MessageSquare,
  RotateCcw,
  Save,
  UsersRound,
  Globe,
} from 'lucide-react'
import { toast } from 'sonner'
import { AppCard } from '@/components/app-card'
import { useConfirm } from '@/components/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  previewEmailTemplate,
  resetEmailTemplate,
  saveEmailTemplate,
} from '@/features/email/Actions/emailTemplateActions'
import {
  BODY_MAX,
  type EmailTemplateDefinition,
  type EmailTemplateGroup,
  SUBJECT_MAX,
} from '@/features/email/Lib/emailTemplates'
import { ReadOnlyBanner, ReadOnlyWrapper, SaveButton } from '../read-only-guard'

type Template = EmailTemplateDefinition & { subject: string; body: string; isCustom: boolean }

const GROUPS: Array<{ group: EmailTemplateGroup; title: string; icon: typeof FileText }> = [
  { group: 'documents', title: 'Documents', icon: FileText },
  { group: 'messages', title: 'Messages', icon: MessageSquare },
  { group: 'portal', title: 'Customer portal', icon: Globe },
  { group: 'team', title: 'Team', icon: UsersRound },
]

/**
 * Settings -> Email templates. Every email here is sent through its template,
 * so the wording saved is the wording customers receive.
 */
export function EmailTemplatesSettings({ templates }: { templates: Template[] }) {
  const [editing, setEditing] = useState<Template | null>(null)

  return (
    <div className="space-y-6">
      <ReadOnlyBanner />
      <div>
        <h2 className="text-lg font-semibold">Email templates</h2>
        <p className="text-sm text-muted-foreground">
          The wording of the emails WRMS Pro sends for you. Attachments, buttons and your branding
          are added automatically.
        </p>
      </div>

      {GROUPS.map(({ group, title, icon }) => (
        <AppCard key={group} icon={icon} title={title} contentClassName="p-0">
          <ul className="divide-y">
            {templates
              .filter((template) => template.group === group)
              .map((template) => (
                <li key={template.kind} className="flex items-center gap-3 px-5 py-3">
                  <Mail className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {template.label}
                      <Badge variant={template.isCustom ? 'default' : 'secondary'}>
                        {template.isCustom ? 'Custom' : 'Built-in'}
                      </Badge>
                      <span className="text-xs font-normal text-success">In use</span>
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{template.description}</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEditing(template)}
                  >
                    Edit
                  </Button>
                </li>
              ))}
          </ul>
        </AppCard>
      ))}

      {editing && (
        <TemplateEditor key={editing.kind} template={editing} onClose={() => setEditing(null)} />
      )}
    </div>
  )
}

function TemplateEditor({ template, onClose }: { template: Template; onClose: () => void }) {
  const router = useRouter()
  const confirm = useConfirm()
  const [subject, setSubject] = useState(template.subject)
  const [body, setBody] = useState(template.body)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  function insertVariable(name: string) {
    const token = `{${name}}`
    const area = bodyRef.current
    if (!area) {
      setBody((value) => value + token)
      return
    }
    const start = area.selectionStart ?? body.length
    const end = area.selectionEnd ?? body.length
    const next = body.slice(0, start) + token + body.slice(end)
    setBody(next)
    requestAnimationFrame(() => {
      area.focus()
      area.setSelectionRange(start + token.length, start + token.length)
    })
  }

  async function showPreview() {
    setPreviewing(true)
    try {
      const result = await previewEmailTemplate({ kind: template.kind, subject, body })
      if (!result.success || !result.data) {
        setError(result.error ?? 'The preview could not be made.')
        return
      }
      setError(result.data.problem)
      setPreview({ subject: result.data.subject, html: result.data.html })
    } finally {
      setPreviewing(false)
    }
  }

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const result = await saveEmailTemplate({ kind: template.kind, subject, body })
      if (!result.success) {
        setError(result.error ?? 'The template could not be saved.')
        return
      }
      toast.success(`"${template.label}" saved. The next email uses it.`)
      router.refresh()
      onClose()
    } finally {
      setSaving(false)
    }
  }

  async function restore() {
    const ok = await confirm({
      title: 'Restore the built-in template?',
      description: `Your wording for "${template.label}" will be replaced by the built-in one.`,
      confirmLabel: 'Restore built-in',
    })
    if (!ok) return
    setSaving(true)
    try {
      const result = await resetEmailTemplate({ kind: template.kind })
      if (!result.success) {
        setError(result.error ?? 'The template could not be restored.')
        return
      }
      toast.success(`"${template.label}" is back to the built-in wording.`)
      router.refresh()
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit “{template.label}”</DialogTitle>
          <DialogDescription>{template.description}</DialogDescription>
        </DialogHeader>

        <ReadOnlyWrapper>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="email-template-subject">Subject</Label>
              <Input
                id="email-template-subject"
                value={subject}
                maxLength={SUBJECT_MAX}
                onChange={(event) => setSubject(event.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="email-template-body">Message</Label>
              <Textarea
                id="email-template-body"
                ref={bodyRef}
                value={body}
                rows={9}
                maxLength={BODY_MAX}
                onChange={(event) => setBody(event.target.value)}
                aria-describedby="email-template-body-hint"
              />
              <p id="email-template-body-hint" className="text-xs text-muted-foreground">
                Leave a blank line between paragraphs.
                {template.requiredInBody.length > 0 &&
                  ` Must include ${template.requiredInBody.map((name) => `{${name}}`).join(' and ')}.`}
              </p>
            </div>
            <div className="grid gap-2">
              <p className="text-sm font-medium">Placeholders</p>
              <div className="flex flex-wrap gap-2">
                {template.variables.map((variable) => (
                  <Button
                    key={variable.name}
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => insertVariable(variable.name)}
                    title={variable.description}
                    className="font-mono"
                  >
                    {`{${variable.name}}`}
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Select one to insert it into the message.
              </p>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive-text"
              >
                {error}
              </p>
            )}

            {preview && (
              <div className="grid gap-2">
                <p className="text-sm">
                  <span className="text-muted-foreground">Subject: </span>
                  <span className="font-medium">{preview.subject}</span>
                </p>
                <iframe
                  title={`Preview of ${template.label}`}
                  srcDoc={preview.html}
                  sandbox=""
                  className="h-96 w-full rounded-md border bg-white"
                />
                <p className="text-xs text-muted-foreground">Shown with sample values.</p>
              </div>
            )}
          </div>
        </ReadOnlyWrapper>

        <DialogFooter className="gap-2 sm:justify-between">
          <div className="flex gap-2">
            <SaveButton>
              {template.isCustom && (
                <Button type="button" variant="outline" onClick={restore} disabled={saving}>
                  <RotateCcw className="h-4 w-4" aria-hidden />
                  Restore built-in
                </Button>
              )}
            </SaveButton>
            <Button type="button" variant="outline" onClick={showPreview} disabled={previewing}>
              {previewing ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Eye className="h-4 w-4" aria-hidden />
              )}
              Preview
            </Button>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <SaveButton>
              <Button type="button" onClick={save} disabled={saving}>
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Save className="h-4 w-4" aria-hidden />
                )}
                Save
              </Button>
            </SaveButton>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
