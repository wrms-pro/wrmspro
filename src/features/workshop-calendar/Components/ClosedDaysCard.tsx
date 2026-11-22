'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Loader2, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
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
import {
  createClosure,
  deleteClosure,
  updateClosure,
  type ClosureView,
} from '../Actions/closureActions'
import { formatDateRange } from '../Lib/format'
import { ClosureDialog } from './ClosureDialog'

interface Props {
  initialClosures: ClosureView[]
  canEdit: boolean
}

export function ClosedDaysCard({ initialClosures, canEdit }: Props) {
  const t = useTranslations('workshopCalendar.closures')
  const locale = useLocale()
  const router = useRouter()
  const [closures, setClosures] = useState<ClosureView[]>(initialClosures)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [editingClosure, setEditingClosure] = useState<ClosureView | null>(null)
  const [toDelete, setToDelete] = useState<ClosureView | null>(null)
  const [saving, setSaving] = useState(false)

  const handleSave = async (data: {
    id?: string
    name: string
    startDate: string
    endDate: string
    startTime?: string | null
    endTime?: string | null
    repeatsYearly: boolean
  }) => {
    setSaving(true)
    try {
      if (data.id) {
        const res = await updateClosure(data)
        if (!res.success || !res.data) throw new Error(res.error || 'Failed to update closure')
        const updated = res.data
        setClosures((prev) => prev.map((c) => (c.id === data.id ? updated : c)))
        toast.success(t('saved', { defaultMessage: 'Closure saved' }))
      } else {
        const res = await createClosure(data)
        if (!res.success || !res.data) throw new Error(res.error || 'Failed to create closure')
        const created = res.data
        setClosures((prev) => [...prev, created])
        toast.success(t('saved', { defaultMessage: 'Closure created' }))
      }
      setDialogOpen(false)
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not save closure')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!toDelete) return
    setSaving(true)
    try {
      const res = await deleteClosure(toDelete.id)
      if (!res.success) throw new Error(res.error || 'Failed to delete closure')
      setClosures((prev) => prev.filter((c) => c.id !== toDelete.id))
      toast.success(t('removed', { defaultMessage: 'Closure removed' }))
      setConfirmOpen(false)
      setToDelete(null)
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not remove closure')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppCard
      title={t('title', { defaultMessage: 'Custom Closed Days' })}
      description={t('description', {
        defaultMessage: 'Dates your workshop is closed for stocktaking, maintenance, staff events, or local holidays.',
      })}
      action={
        canEdit ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setEditingClosure(null)
              setDialogOpen(true)
            }}
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            {t('add', { defaultMessage: 'Add closure' })}
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-2">
        {closures.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            {t('empty', { defaultMessage: 'No custom closed days scheduled.' })}
          </p>
        ) : (
          <div className="divide-y divide-border/60">
            {closures.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-2.5 text-sm"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-foreground">{c.name}</span>
                    {c.repeatsYearly && (
                      <Badge variant="secondary" className="text-[10px] px-1 py-0 h-4">
                        <RefreshCw className="mr-1 h-2.5 w-2.5" />
                        Repeats Yearly
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground font-mono">
                    {formatDateRange(c.startDate, c.endDate, c.startTime, c.endTime, locale)}
                  </p>
                </div>

                {canEdit && (
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Edit closure"
                      className="h-7 w-7 text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        setEditingClosure(c)
                        setDialogOpen(true)
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Delete closure"
                      className="h-7 w-7 text-destructive hover:bg-destructive/10"
                      onClick={() => {
                        setToDelete(c)
                        setConfirmOpen(true)
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <ClosureDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        closure={editingClosure}
        onSave={handleSave}
        saving={saving}
      />

      {/* Delete Confirmation */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>
              {t('removeTitle', {
                name: toDelete?.name ?? '',
                defaultMessage: `Remove ${toDelete?.name ?? ''}?`,
              })}
            </DialogTitle>
            <DialogDescription>
              {t('removeBody', {
                defaultMessage: 'The workshop will be considered open during these dates unless covered by another closure.',
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={saving}>
              {t('cancel', { defaultMessage: 'Cancel' })}
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('remove', { defaultMessage: 'Remove' })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppCard>
  )
}
