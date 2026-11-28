'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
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
  createAbsence,
  deleteAbsence,
  updateAbsence,
  type AbsenceView,
} from '../Actions/absenceActions'
import { formatDateRange } from '../Lib/format'
import { TimeOffDialog, type TechnicianOption } from './TimeOffDialog'

interface Props {
  initialAbsences: AbsenceView[]
  technicians: TechnicianOption[]
  canEdit: boolean
}

export function TimeOffList({ initialAbsences, technicians, canEdit }: Props) {
  const t = useTranslations('workshopCalendar.timeOff')
  const locale = useLocale()
  const router = useRouter()
  const [absences, setAbsences] = useState<AbsenceView[]>(initialAbsences)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [editingAbsence, setEditingAbsence] = useState<AbsenceView | null>(null)
  const [toDelete, setToDelete] = useState<AbsenceView | null>(null)
  const [saving, setSaving] = useState(false)

  const handleSave = async (data: {
    id?: string
    technicianId: string
    startDate: string
    endDate: string
    startTime?: string | null
    endTime?: string | null
    reason: 'holiday' | 'sick' | 'training' | 'other'
    note?: string | null
  }) => {
    setSaving(true)
    try {
      if (data.id) {
        const res = await updateAbsence(data)
        if (!res.success || !res.data) throw new Error(res.error || 'Failed to update leave')
        const updated = res.data
        setAbsences((prev) => prev.map((a) => (a.id === data.id ? updated : a)))
        toast.success(t('saved', { defaultMessage: 'Leave record updated' }))
      } else {
        const res = await createAbsence(data)
        if (!res.success || !res.data) throw new Error(res.error || 'Failed to schedule leave')
        const created = res.data
        setAbsences((prev) => [...prev, created])
        toast.success(t('saved', { defaultMessage: 'Leave scheduled' }))
      }
      setDialogOpen(false)
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not save leave')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!toDelete) return
    setSaving(true)
    try {
      const res = await deleteAbsence(toDelete.id)
      if (!res.success) throw new Error(res.error || 'Failed to delete leave record')
      setAbsences((prev) => prev.filter((a) => a.id !== toDelete.id))
      toast.success(t('removed', { defaultMessage: 'Leave record removed' }))
      setConfirmOpen(false)
      setToDelete(null)
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not remove leave record')
    } finally {
      setSaving(false)
    }
  }

  const reasonBadge = (reason: string) => {
    switch (reason) {
      case 'sick':
        return (
          <Badge variant="destructive" className="text-[10px] px-1 py-0 h-4">
            Sick Leave
          </Badge>
        )
      case 'training':
        return (
          <Badge
            variant="secondary"
            className="text-[10px] px-1 py-0 h-4 bg-sky-500/10 text-sky-700 dark:text-sky-300"
          >
            Training
          </Badge>
        )
      case 'other':
        return (
          <Badge variant="outline" className="text-[10px] px-1 py-0 h-4">
            Other
          </Badge>
        )
      default:
        return (
          <Badge
            variant="secondary"
            className="text-[10px] px-1 py-0 h-4 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          >
            Holiday
          </Badge>
        )
    }
  }

  return (
    <AppCard
      title={t('title', { defaultMessage: 'Technician Leave & Time Off' })}
      description={t('description', {
        defaultMessage:
          'Track scheduled vacation, sick days, training and leave for workshop technicians. Unavailable periods are shaded on the workboard.',
      })}
      action={
        canEdit && technicians.length > 0 ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setEditingAbsence(null)
              setDialogOpen(true)
            }}
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            {t('add', { defaultMessage: 'Book time off' })}
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-2">
        {absences.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            {t('empty', { defaultMessage: 'No technician leave scheduled.' })}
          </p>
        ) : (
          <div className="divide-y divide-border/60">
            {absences.map((a) => (
              <div key={a.id} className="flex items-center justify-between py-2.5 text-sm">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-foreground">{a.technicianName}</span>
                    {reasonBadge(a.reason)}
                  </div>
                  <p className="text-xs text-muted-foreground font-mono">
                    {formatDateRange(a.startDate, a.endDate, a.startTime, a.endTime, locale)}
                  </p>
                  {a.note && <p className="text-xs text-muted-foreground italic">{a.note}</p>}
                </div>

                {canEdit && (
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Edit time off"
                      className="h-7 w-7 text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        setEditingAbsence(a)
                        setDialogOpen(true)
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Delete time off"
                      className="h-7 w-7 text-destructive hover:bg-destructive/10"
                      onClick={() => {
                        setToDelete(a)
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

      <TimeOffDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        absence={editingAbsence}
        technicians={technicians}
        onSave={handleSave}
        saving={saving}
      />

      {/* Delete Confirmation */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>
              {t('removeTitle', {
                name: toDelete?.technicianName ?? '',
                defaultMessage: `Remove leave for ${toDelete?.technicianName ?? ''}?`,
              })}
            </DialogTitle>
            <DialogDescription>
              {t('removeBody', {
                defaultMessage:
                  'The technician will be marked as available for scheduling on these dates.',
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
