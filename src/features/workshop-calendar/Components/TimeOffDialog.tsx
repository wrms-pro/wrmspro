'use client'

import { useState, useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2 } from 'lucide-react'
import { toDateInputValue } from '@/lib/format'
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
import type { AbsenceView } from '../Actions/absenceActions'

export interface TechnicianOption {
  id: string
  name: string
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  absence: AbsenceView | null
  technicians: TechnicianOption[]
  onSave: (data: {
    id?: string
    technicianId: string
    startDate: string
    endDate: string
    startTime?: string | null
    endTime?: string | null
    reason: 'holiday' | 'sick' | 'training' | 'other'
    note?: string | null
  }) => Promise<void>
  saving: boolean
}

export function TimeOffDialog({ open, onOpenChange, absence, technicians, onSave, saving }: Props) {
  const t = useTranslations('workshopCalendar.timeOff')
  const [technicianId, setTechnicianId] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [reason, setReason] = useState<'holiday' | 'sick' | 'training' | 'other'>('holiday')
  const [hasPartialHours, setHasPartialHours] = useState(false)
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [note, setNote] = useState('')

  useEffect(() => {
    if (absence) {
      setTechnicianId(absence.technicianId)
      setStartDate(absence.startDate)
      setEndDate(absence.endDate)
      setReason((absence.reason as any) || 'holiday')
      setHasPartialHours(Boolean(absence.startTime || absence.endTime))
      setStartTime(absence.startTime || '')
      setEndTime(absence.endTime || '')
      setNote(absence.note || '')
    } else {
      const today = toDateInputValue()
      setTechnicianId(technicians[0]?.id || '')
      setStartDate(today)
      setEndDate(today)
      setReason('holiday')
      setHasPartialHours(false)
      setStartTime('')
      setEndTime('')
      setNote('')
    }
  }, [absence, open, technicians])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!technicianId || !startDate || !endDate) return

    await onSave({
      id: absence?.id,
      technicianId,
      startDate,
      endDate,
      startTime: hasPartialHours && startTime ? startTime : null,
      endTime: hasPartialHours && endTime ? endTime : null,
      reason,
      note: note.trim() || null,
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>
              {absence
                ? t('editTitle', { defaultMessage: 'Edit leave' })
                : t('addTitle', { defaultMessage: 'Book time off' })}
            </DialogTitle>
            <DialogDescription>
              {t('dialogBody', {
                defaultMessage:
                  'Schedule technician vacation, sick leave, training or other absence. Workboard lane will shade this technician as away.',
              })}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-3">
            <div className="space-y-1.5">
              <Label htmlFor="absence-tech">
                {t('technician', { defaultMessage: 'Technician' })}
              </Label>
              <Select value={technicianId} onValueChange={setTechnicianId}>
                <SelectTrigger id="absence-tech">
                  <SelectValue placeholder="Select technician" />
                </SelectTrigger>
                <SelectContent>
                  {technicians.map((tech) => (
                    <SelectItem key={tech.id} value={tech.id}>
                      {tech.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="absence-reason">{t('reason', { defaultMessage: 'Reason' })}</Label>
              <Select value={reason} onValueChange={(v: any) => setReason(v)}>
                <SelectTrigger id="absence-reason">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="holiday">Vacation / Holiday</SelectItem>
                  <SelectItem value="sick">Sick Leave</SelectItem>
                  <SelectItem value="training">Training</SelectItem>
                  <SelectItem value="other">Other Absence</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="absence-start">
                  {t('startDate', { defaultMessage: 'From date' })}
                </Label>
                <Input
                  id="absence-start"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value)
                    if (endDate < e.target.value) setEndDate(e.target.value)
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="absence-end">{t('endDate', { defaultMessage: 'To date' })}</Label>
                <Input
                  id="absence-end"
                  type="date"
                  required
                  min={startDate}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border/70 p-3">
              <div className="space-y-0.5">
                <Label htmlFor="partial-absence-switch" className="text-sm font-medium">
                  {t('partialHours', { defaultMessage: 'Specific hours' })}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t('partialHint', { defaultMessage: 'Leave off for entire day away' })}
                </p>
              </div>
              <Switch
                id="partial-absence-switch"
                checked={hasPartialHours}
                onCheckedChange={setHasPartialHours}
              />
            </div>

            {hasPartialHours && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <Label htmlFor="absence-start-time">
                    {t('startTime', { defaultMessage: 'From time' })}
                  </Label>
                  <Input
                    id="absence-start-time"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="absence-end-time">
                    {t('endTime', { defaultMessage: 'Until time' })}
                  </Label>
                  <Input
                    id="absence-end-time"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="absence-note">
                {t('note', { defaultMessage: 'Note (optional)' })}
              </Label>
              <Textarea
                id="absence-note"
                rows={2}
                maxLength={300}
                value={note}
                placeholder="Optional notes or details"
                onChange={(e) => setNote(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              {t('cancel', { defaultMessage: 'Cancel' })}
            </Button>
            <Button type="submit" disabled={saving || !technicianId}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('save', { defaultMessage: 'Save leave' })}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
