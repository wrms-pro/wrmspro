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
import { Switch } from '@/components/ui/switch'
import type { ClosureView } from '../Actions/closureActions'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  closure: ClosureView | null
  onSave: (data: {
    id?: string
    name: string
    startDate: string
    endDate: string
    startTime?: string | null
    endTime?: string | null
    repeatsYearly: boolean
  }) => Promise<void>
  saving: boolean
}

export function ClosureDialog({ open, onOpenChange, closure, onSave, saving }: Props) {
  const t = useTranslations('workshopCalendar.closures')
  const [name, setName] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [hasPartialHours, setHasPartialHours] = useState(false)
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [repeatsYearly, setRepeatsYearly] = useState(false)

  useEffect(() => {
    if (closure) {
      setName(closure.name)
      setStartDate(closure.startDate)
      setEndDate(closure.endDate)
      setHasPartialHours(Boolean(closure.startTime || closure.endTime))
      setStartTime(closure.startTime || '')
      setEndTime(closure.endTime || '')
      setRepeatsYearly(closure.repeatsYearly)
    } else {
      const today = toDateInputValue()
      setName('')
      setStartDate(today)
      setEndDate(today)
      setHasPartialHours(false)
      setStartTime('')
      setEndTime('')
      setRepeatsYearly(false)
    }
  }, [closure, open])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !startDate || !endDate) return

    await onSave({
      id: closure?.id,
      name: name.trim(),
      startDate,
      endDate,
      startTime: hasPartialHours && startTime ? startTime : null,
      endTime: hasPartialHours && endTime ? endTime : null,
      repeatsYearly,
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>
              {closure
                ? t('editTitle', { defaultMessage: 'Edit closure' })
                : t('addTitle', { defaultMessage: 'New closure' })}
            </DialogTitle>
            <DialogDescription>
              {t('dialogBody', {
                defaultMessage:
                  'Days or hours the workshop is closed for staff training, renovation, or special holidays.',
              })}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-3">
            <div className="space-y-1.5">
              <Label htmlFor="closure-name">{t('name', { defaultMessage: 'Closure name' })}</Label>
              <Input
                id="closure-name"
                value={name}
                required
                maxLength={100}
                placeholder="e.g. Workshop Renovation, Team Training"
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="start-date">
                  {t('startDate', { defaultMessage: 'From date' })}
                </Label>
                <Input
                  id="start-date"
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
                <Label htmlFor="end-date">{t('endDate', { defaultMessage: 'To date' })}</Label>
                <Input
                  id="end-date"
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
                <Label htmlFor="partial-switch" className="text-sm font-medium">
                  {t('partialHours', { defaultMessage: 'Specific closed hours' })}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t('partialHint', { defaultMessage: 'Leave off to close the full day' })}
                </p>
              </div>
              <Switch
                id="partial-switch"
                checked={hasPartialHours}
                onCheckedChange={setHasPartialHours}
              />
            </div>

            {hasPartialHours && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <Label htmlFor="start-time">
                    {t('startTime', { defaultMessage: 'From time' })}
                  </Label>
                  <Input
                    id="start-time"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="end-time">{t('endTime', { defaultMessage: 'Until time' })}</Label>
                  <Input
                    id="end-time"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between rounded-lg border border-border/70 p-3">
              <div className="space-y-0.5">
                <Label htmlFor="repeats-switch" className="text-sm font-medium">
                  {t('repeatsYearly', { defaultMessage: 'Repeats every year' })}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t('repeatsHint', {
                    defaultMessage: 'Closes on these calendar dates every year',
                  })}
                </p>
              </div>
              <Switch
                id="repeats-switch"
                checked={repeatsYearly}
                onCheckedChange={setRepeatsYearly}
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
            <Button type="submit" disabled={saving || !name.trim()}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('save', { defaultMessage: 'Save closure' })}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
