'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { ArrowDown, ArrowUp, BellRing, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { AppCard } from '@/components/app-card'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import {
  SEMANTIC_BADGE_COLORS,
  STAGES,
  STATUS_MESSAGE_TOKENS,
  type Stage,
  type StatusColor,
  type WorkOrderStatusOption,
  statusColorClasses,
} from '../Lib/stages'
import {
  archiveWorkOrderStatus,
  createWorkOrderStatus,
  reorderWorkOrderStatuses,
  updateWorkOrderStatus,
} from '../Actions/workOrderStatusActions'

interface Props {
  initialStatuses: WorkOrderStatusOption[]
  canManage: boolean
}

const SUGGESTIONS = [
  {
    name: 'Ready for pickup',
    stage: 'completed' as Stage,
    color: 'success' as StatusColor,
    notify: true,
    message: 'Hi {customer_name}, your {vehicle} is ready for pickup at {company_name}.',
  },
  {
    name: 'Waiting for customer',
    stage: 'in-progress' as Stage,
    color: 'warning' as StatusColor,
    notify: false,
    message: '',
  },
  {
    name: 'Waiting for approval',
    stage: 'in-progress' as Stage,
    color: 'info' as StatusColor,
    notify: true,
    message:
      'Hi {customer_name}, we need your approval on your {vehicle} before proceeding. Please contact {company_name}.',
  },
]

export function WorkOrderStatusSettings({ initialStatuses, canManage }: Props) {
  const t = useTranslations('settings.workOrderStatuses')
  const router = useRouter()
  const [statuses, setStatuses] = useState<WorkOrderStatusOption[]>(initialStatuses)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [editing, setEditing] = useState<WorkOrderStatusOption | null>(null)
  const [toDelete, setToDelete] = useState<WorkOrderStatusOption | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  // Dialog form state
  const [name, setName] = useState('')
  const [stage, setStage] = useState<Stage>('in-progress')
  const [color, setColor] = useState<StatusColor>('neutral')
  const [notifyCustomer, setNotifyCustomer] = useState(false)
  const [messageTemplate, setMessageTemplate] = useState('')

  function openCreate(defaultStage: Stage = 'in-progress') {
    setEditing(null)
    setName('')
    setStage(defaultStage)
    setColor('slate')
    setNotifyCustomer(false)
    setMessageTemplate('')
    setDialogOpen(true)
  }

  function openEdit(status: WorkOrderStatusOption) {
    setEditing(status)
    setName(status.name)
    setStage(status.stage)
    setColor((status.color as StatusColor) || 'slate')
    setNotifyCustomer(status.notifyCustomer)
    setMessageTemplate(status.messageTemplate || '')
    setDialogOpen(true)
  }

  function applySuggestion(s: (typeof SUGGESTIONS)[number]) {
    setEditing(null)
    setName(s.name)
    setStage(s.stage)
    setColor(s.color)
    setNotifyCustomer(s.notify)
    setMessageTemplate(s.message)
    setDialogOpen(true)
  }

  async function handleSave() {
    if (!name.trim()) {
      toast.error(t('nameRequired', { defaultMessage: 'Please give the status a name' }))
      return
    }

    setIsSaving(true)
    try {
      if (editing) {
        const res = await updateWorkOrderStatus({
          id: editing.id,
          name: name.trim(),
          stage,
          color,
          notifyCustomer,
          messageTemplate: messageTemplate.trim() || undefined,
        })
        if (!res.success || !res.data) {
          throw new Error(res.error || t('failed', { defaultMessage: 'Could not save the status' }))
        }
        const updated = res.data
        setStatuses((prev) =>
          prev.map((s) => (s.id === editing.id ? { ...s, ...updated, stage } : s))
        )
        toast.success(t('saved', { defaultMessage: 'Status saved' }))
      } else {
        const res = await createWorkOrderStatus({
          name: name.trim(),
          stage,
          color,
          notifyCustomer,
          messageTemplate: messageTemplate.trim() || undefined,
        })
        if (!res.success || !res.data) {
          throw new Error(res.error || t('failed', { defaultMessage: 'Could not save the status' }))
        }
        const created = res.data
        setStatuses((prev) => [...prev, { ...created, stage }])
        toast.success(t('saved', { defaultMessage: 'Status saved' }))
      }
      setDialogOpen(false)
      router.refresh()
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : t('failed', { defaultMessage: 'Could not save the status' })
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function handleDelete() {
    if (!toDelete) return
    setIsSaving(true)
    try {
      const res = await archiveWorkOrderStatus(toDelete.id)
      if (!res.success) {
        throw new Error(res.error || t('failed', { defaultMessage: 'Could not remove status' }))
      }
      setStatuses((prev) => prev.filter((s) => s.id !== toDelete.id))
      toast.success(t('removed', { defaultMessage: 'Status removed' }))
      setConfirmOpen(false)
      setToDelete(null)
      router.refresh()
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : t('failed', { defaultMessage: 'Could not remove status' })
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function move(status: WorkOrderStatusOption, direction: 'up' | 'down') {
    const stageItems = statuses
      .filter((s) => s.stage === status.stage)
      .sort((a, b) => a.sortOrder - b.sortOrder)
    const idx = stageItems.findIndex((s) => s.id === status.id)
    if (idx === -1) return
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1
    if (targetIdx < 0 || targetIdx >= stageItems.length) return

    const reordered = [...stageItems]
    const temp = reordered[idx]
    reordered[idx] = reordered[targetIdx]
    reordered[targetIdx] = temp

    const ids = reordered.map((s) => s.id)
    try {
      const res = await reorderWorkOrderStatuses({ stage: status.stage, ids })
      if (!res.success) {
        throw new Error(res.error || t('failed', { defaultMessage: 'Could not reorder statuses' }))
      }
      setStatuses((prev) => {
        const otherStages = prev.filter((s) => s.stage !== status.stage)
        const updated = reordered.map((item, i) => ({ ...item, sortOrder: i }))
        return [...otherStages, ...updated]
      })
      router.refresh()
    } catch {
      toast.error(t('failed', { defaultMessage: 'Could not reorder statuses' }))
    }
  }

  return (
    <div className="space-y-6">
      {/* Suggestions bar */}
      {canManage && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-muted/30 p-3">
          <span className="text-xs font-medium text-muted-foreground">
            {t('suggestionsLabel', { defaultMessage: 'Quick add:' })}
          </span>
          {SUGGESTIONS.map((s) => (
            <Button
              key={s.name}
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() => applySuggestion(s)}
            >
              <Plus className="mr-1 h-3 w-3" />
              {s.name}
            </Button>
          ))}
        </div>
      )}

      {/* Stage Cards */}
      {STAGES.map((stg) => {
        const items = statuses
          .filter((s) => s.stage === stg)
          .sort((a, b) => a.sortOrder - b.sortOrder)

        return (
          <AppCard
            key={stg}
            title={
              stg === 'pending' ? 'Pending' : stg === 'in-progress' ? 'In Progress' : 'Completed'
            }
            description={t(`stageHints.${stg}`, {
              defaultMessage:
                stg === 'pending'
                  ? 'Before work starts. The job counts as open.'
                  : stg === 'in-progress'
                    ? 'While the vehicle is being worked on. The job counts as open.'
                    : 'The work is done. The customer can see and pay the invoice.',
            })}
            action={
              canManage ? (
                <Button size="sm" variant="outline" onClick={() => openCreate(stg)}>
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  {t('add', { defaultMessage: 'Add status' })}
                </Button>
              ) : undefined
            }
          >
            <div className="space-y-2">
              {/* Built-in status note for in-progress */}
              {stg === 'in-progress' && (
                <div className="flex items-center justify-between rounded-md border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    <span>Waiting for parts</span>
                  </div>
                  <Badge variant="secondary" className="text-xs">
                    {t('builtIn', { defaultMessage: 'Built in' })}
                  </Badge>
                </div>
              )}

              {items.length === 0 && stg !== 'in-progress' ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  {t('empty', { defaultMessage: 'No statuses of your own here yet.' })}
                </p>
              ) : (
                items.map((item, idx) => {
                  const colors = statusColorClasses(item.color)

                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded-md border border-border bg-card px-3 py-2 text-sm transition-colors hover:bg-muted/40"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className={`h-2.5 w-2.5 rounded-full ${colors.dot}`} />
                        <span className="font-medium text-foreground">{item.name}</span>
                        {item.notifyCustomer && (
                          <Badge
                            variant="outline"
                            className="flex items-center gap-1 border-primary/30 bg-primary/10 text-xs text-primary"
                          >
                            <BellRing className="h-3 w-3" />
                            {t('asksToNotify', { defaultMessage: 'Offers to notify' })}
                          </Badge>
                        )}
                      </div>

                      {canManage && (
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            disabled={idx === 0}
                            onClick={() => move(item, 'up')}
                            aria-label={t('moveUp', { defaultMessage: 'Move up' })}
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            disabled={idx === items.length - 1}
                            onClick={() => move(item, 'down')}
                            aria-label={t('moveDown', { defaultMessage: 'Move down' })}
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            onClick={() => openEdit(item)}
                            aria-label={t('edit', { defaultMessage: 'Edit' })}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-destructive hover:bg-destructive/10"
                            onClick={() => {
                              setToDelete(item)
                              setConfirmOpen(true)
                            }}
                            aria-label={t('remove', { defaultMessage: 'Remove' })}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          </AppCard>
        )
      })}

      {/* Add / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>
              {editing
                ? t('editTitle', { defaultMessage: 'Edit status' })
                : t('addTitle', { defaultMessage: 'New status' })}
            </DialogTitle>
            <DialogDescription>
              {t('dialogBody', {
                defaultMessage:
                  'A status is a label with a semantic colour. The stage it sits under decides how the job is scheduled and tracked.',
              })}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Status Name */}
            <div className="space-y-1.5">
              <Label htmlFor="status-name">{t('name', { defaultMessage: 'Name' })}</Label>
              <Input
                id="status-name"
                value={name}
                maxLength={40}
                placeholder={t('namePlaceholder', { defaultMessage: 'e.g. Ready for pickup' })}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            {/* Stage Selector */}
            <div className="space-y-1.5">
              <Label htmlFor="status-stage">{t('stage', { defaultMessage: 'Stage' })}</Label>
              <Select value={stage} onValueChange={(v) => setStage(v as Stage)}>
                <SelectTrigger id="status-stage">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">Pending (Before work starts)</SelectItem>
                  <SelectItem value="in-progress">In Progress (Active work)</SelectItem>
                  <SelectItem value="completed">Completed (Work finished)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Semantic Color Picker */}
            <div className="space-y-1.5">
              <Label>{t('color', { defaultMessage: 'Colour' })}</Label>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {SEMANTIC_BADGE_COLORS.map((c) => {
                  const cfg = statusColorClasses(c)
                  const isSelected = color === c

                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`flex flex-col items-center gap-1 rounded-md border p-2 text-xs transition-all ${
                        isSelected
                          ? 'border-primary ring-2 ring-primary/30 bg-accent'
                          : 'border-border/60 hover:bg-muted/50'
                      }`}
                    >
                      <span className={`h-3.5 w-3.5 rounded-full ${cfg.dot}`} />
                      <span className="capitalize text-muted-foreground">{cfg.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Customer Notification Toggle */}
            <div className="space-y-2 rounded-lg border border-border/80 bg-muted/20 p-3">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label htmlFor="notify-switch" className="text-sm font-medium">
                    {t('notify', { defaultMessage: 'Offer to notify customer' })}
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    {t('notifyHint', {
                      defaultMessage:
                        'When this status is selected on a job, offer SMS or WhatsApp notification.',
                    })}
                  </p>
                </div>
                <Switch
                  id="notify-switch"
                  checked={notifyCustomer}
                  onCheckedChange={setNotifyCustomer}
                />
              </div>

              {notifyCustomer && (
                <div className="mt-2 space-y-2 pt-2 border-t border-border/60">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="msg-template" className="text-xs">
                      {t('message', { defaultMessage: 'Notification Message Template' })}
                    </Label>
                    <span className="text-[10px] text-muted-foreground">
                      {messageTemplate.length}/600
                    </span>
                  </div>
                  <Textarea
                    id="msg-template"
                    rows={3}
                    maxLength={600}
                    value={messageTemplate}
                    placeholder="Hi {customer_name}, your {vehicle} is ready for pickup at {company_name}."
                    onChange={(e) => setMessageTemplate(e.target.value)}
                    className="text-xs font-mono"
                  />
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] text-muted-foreground mr-1">
                      {t('tokens', { defaultMessage: 'Insert:' })}
                    </span>
                    {STATUS_MESSAGE_TOKENS.map((token) => (
                      <Button
                        key={token}
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="h-5 px-1.5 text-[10px] font-mono"
                        onClick={() => setMessageTemplate((prev) => `${prev}{${token}}`)}
                      >
                        +{token}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={isSaving}>
              {t('cancel', { defaultMessage: 'Cancel' })}
            </Button>
            <Button onClick={handleSave} disabled={isSaving}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('save', { defaultMessage: 'Save' })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>
              {t('removeTitle', {
                name: toDelete?.name ?? '',
                defaultMessage: `Remove ${toDelete?.name ?? ''}?`,
              })}
            </DialogTitle>
            <DialogDescription>
              {t('removeBody', {
                defaultMessage:
                  'This status will be removed from future selection menus. Existing work orders carrying this status will preserve their history and labels intact.',
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={isSaving}>
              {t('cancel', { defaultMessage: 'Cancel' })}
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={isSaving}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('remove', { defaultMessage: 'Remove' })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
