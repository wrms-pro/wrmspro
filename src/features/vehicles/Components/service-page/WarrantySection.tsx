'use client'

import { useState, useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { ChevronDown, ChevronRight, Shield, X, Info } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { useFormatDate } from '@/lib/use-format-date'
import {
  ACL_STATUTORY_WARRANTY_NOTICE_SHORT,
  computeWarrantyExpiration,
  WARRANTY_NONE,
  type WarrantyChoice,
} from '@/lib/warranty'
import { cn } from '@/lib/utils'

interface WarrantySectionProps {
  warrantyStatus?: string | null
  warrantyMonths: number | null
  warrantyMileage: number | null
  warrantyNotes: string | null
  serviceDate: string | null
  onWarrantyStatusChange?: (v: string | null) => void
  onWarrantyMonthsChange: (v: number | null) => void
  onWarrantyMileageChange: (v: number | null) => void
  onWarrantyNotesChange: (v: string | null) => void
}

const PRESETS = [3, 6, 12, 24] as const

export function WarrantySection({
  warrantyStatus,
  warrantyMonths,
  warrantyMileage,
  warrantyNotes,
  serviceDate,
  onWarrantyStatusChange,
  onWarrantyMonthsChange,
  onWarrantyMileageChange,
  onWarrantyNotesChange,
}: WarrantySectionProps) {
  const t = useTranslations('service.warranty')
  const tCommon = useTranslations('common')
  const { formatDate } = useFormatDate()

  const currentStatus: WarrantyChoice =
    warrantyStatus === 'included' || warrantyStatus === 'not_included'
      ? warrantyStatus
      : warrantyMonths || warrantyMileage || warrantyNotes
        ? 'included'
        : WARRANTY_NONE

  const hasValues = !!(warrantyStatus || warrantyMonths || warrantyMileage || warrantyNotes)
  const [open, setOpen] = useState(hasValues)

  const expiresAt = useMemo(() => {
    if (currentStatus !== 'included' || !warrantyMonths || !serviceDate) return null
    return computeWarrantyExpiration(serviceDate, warrantyMonths)
  }, [currentStatus, warrantyMonths, serviceDate])

  const handleStatusSelect = (choice: WarrantyChoice) => {
    if (onWarrantyStatusChange) {
      onWarrantyStatusChange(choice === WARRANTY_NONE ? null : choice)
    }
    if (choice === 'not_included') {
      onWarrantyMonthsChange(null)
      onWarrantyMileageChange(null)
    } else if (choice === WARRANTY_NONE) {
      onWarrantyMonthsChange(null)
      onWarrantyMileageChange(null)
      onWarrantyNotesChange(null)
    }
  }

  const handlePresetClick = (months: number) => {
    onWarrantyMonthsChange(warrantyMonths === months ? null : months)
    if (onWarrantyStatusChange && currentStatus !== 'included') {
      onWarrantyStatusChange('included')
    }
  }

  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="flex flex-1 items-center gap-2 text-left"
          onClick={() => setOpen((prev) => !prev)}
        >
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
          )}
          <Shield className="h-3.5 w-3.5 text-muted-foreground" />
          <h3 className="text-sm font-semibold">{t('title')}</h3>
          {!open && hasValues && (
            <span className="text-xs text-muted-foreground">
              {currentStatus === 'not_included'
                ? 'No warranty'
                : warrantyMonths
                  ? `${warrantyMonths} mo`
                  : 'Included'}
            </span>
          )}
        </button>
        {hasValues && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs text-muted-foreground hover:text-destructive-text"
            onClick={() => {
              if (onWarrantyStatusChange) onWarrantyStatusChange(null)
              onWarrantyMonthsChange(null)
              onWarrantyMileageChange(null)
              onWarrantyNotesChange(null)
            }}
            aria-label={tCommon('shared.close')}
          >
            <X className="h-3 w-3" />
          </Button>
        )}
      </div>

      {open && (
        <div className="mt-3 space-y-4">
          {onWarrantyStatusChange && (
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Commercial Warranty Statement</Label>
              <div className="grid grid-cols-3 gap-1 rounded-md bg-muted p-1">
                {(['none', 'included', 'not_included'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleStatusSelect(opt)}
                    className={cn(
                      'rounded px-2 py-1 text-xs font-medium transition-colors',
                      currentStatus === opt
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {opt === 'none'
                      ? 'None'
                      : opt === 'included'
                        ? 'Warranty Included'
                        : 'No Warranty'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {currentStatus === 'not_included' ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-2.5 dark:border-amber-900 dark:bg-amber-950/30">
              <div className="flex gap-2">
                <Info className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="space-y-1 text-xs text-amber-800 dark:text-amber-300">
                  <p className="font-medium">No Commercial Workshop Warranty</p>
                  <p>{ACL_STATUTORY_WARRANTY_NOTICE_SHORT}</p>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Duration (months) */}
              <div className="space-y-1.5">
                <Label htmlFor="warranty-months" className="text-xs">
                  {t('months')}
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="warranty-months"
                    type="number"
                    min={0}
                    className="h-8 w-24 text-sm"
                    value={warrantyMonths ?? ''}
                    onChange={(e) => {
                      const v = e.target.value
                      onWarrantyMonthsChange(v === '' ? null : Number(v))
                      if (onWarrantyStatusChange && currentStatus !== 'included' && v !== '') {
                        onWarrantyStatusChange('included')
                      }
                    }}
                  />
                  <div className="flex gap-1">
                    {PRESETS.map((m) => (
                      <Button
                        key={m}
                        type="button"
                        variant={warrantyMonths === m ? 'default' : 'outline'}
                        size="sm"
                        className="h-7 rounded-full px-2.5 text-xs"
                        onClick={() => handlePresetClick(m)}
                      >
                        {t(`presets.${m}months` as 'presets.3months')}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Calculated expiration */}
              {expiresAt && (
                <div className="space-y-1">
                  <Label className="text-xs">{t('expiresAt')}</Label>
                  <p className="text-sm text-muted-foreground" suppressHydrationWarning>
                    {formatDate(expiresAt)}
                  </p>
                </div>
              )}

              {/* Mileage limit */}
              <div className="space-y-1.5">
                <Label htmlFor="warranty-mileage" className="text-xs">
                  {t('mileage')}
                </Label>
                <Input
                  id="warranty-mileage"
                  type="number"
                  min={0}
                  className="h-8 w-40 text-sm"
                  value={warrantyMileage ?? ''}
                  onChange={(e) => {
                    const v = e.target.value
                    onWarrantyMileageChange(v === '' ? null : Number(v))
                  }}
                />
              </div>

              {/* Warranty terms */}
              <div className="space-y-1.5">
                <Label className="text-xs">{t('notes')}</Label>
                <Textarea
                  className="min-h-[60px] text-sm"
                  placeholder={t('notesPlaceholder')}
                  value={warrantyNotes ?? ''}
                  onChange={(e) => {
                    const v = e.target.value
                    onWarrantyNotesChange(v === '' ? null : v)
                  }}
                />
              </div>

              <p className="text-[11px] text-muted-foreground">
                {ACL_STATUTORY_WARRANTY_NOTICE_SHORT}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  )
}
