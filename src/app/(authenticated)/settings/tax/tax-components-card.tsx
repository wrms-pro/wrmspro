'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Layers, Loader2, Plus, Save, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { AppCard } from '@/components/app-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { saveTaxComponents } from '@/features/settings/Actions/taxComponentsActions'
import {
  combinedRate,
  MAX_TAX_COMPONENTS,
  type TaxComponent,
  validateTaxComponents,
} from '@/lib/tax-components'
import { ReadOnlyWrapper, SaveButton } from '../read-only-guard'

type Row = { name: string; rate: string; registrationNumber: string }

const toRow = (c: TaxComponent): Row => ({
  name: c.name,
  rate: String(c.rate),
  registrationNumber: c.registrationNumber ?? '',
})

/**
 * More than one tax, e.g. GST and PST. Their rates add up to the combined
 * rate new documents take, and documents name each tax on their tax line.
 */
export function TaxComponentsCard({ initial }: { initial: TaxComponent[] }) {
  const router = useRouter()
  const [rows, setRows] = useState<Row[]>(initial.map(toRow))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const parsed: TaxComponent[] = rows.map((row) => ({
    name: row.name,
    rate: row.rate.trim() === '' ? Number.NaN : Number(row.rate),
    ...(row.registrationNumber.trim() ? { registrationNumber: row.registrationNumber } : {}),
  }))
  const problem = rows.length > 0 ? validateTaxComponents(parsed) : null
  const combined = problem ? null : combinedRate(parsed)

  const update = (index: number, field: keyof Row, value: string) =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, [field]: value } : row)))

  async function save() {
    if (problem) {
      setError(problem)
      return
    }
    setSaving(true)
    setError(null)
    try {
      const result = await saveTaxComponents({ components: parsed })
      if (!result.success) {
        setError(result.error ?? 'The taxes could not be saved.')
        return
      }
      toast.success(
        rows.length === 0
          ? 'Tax breakdown removed'
          : `Taxes saved. New documents use the combined rate of ${result.data?.combinedRate}%.`
      )
      router.refresh()
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppCard icon={Layers} title="Tax breakdown" contentClassName="space-y-4">
      <p className="text-sm text-muted-foreground">
        Charge more than one tax, such as GST and PST. The rates add up to the combined rate new
        invoices, quotes and work orders use, and documents list each tax and its registration
        number. Documents already issued keep the rate they were issued with.
      </p>

      <ReadOnlyWrapper>
        <div className="space-y-3">
          {rows.length === 0 && (
            <p className="rounded-md border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
              One tax at the default rate. Add taxes to split it.
            </p>
          )}
          {rows.map((row, index) => (
            <div
              key={index}
              className="grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_7rem_1fr_auto] sm:items-end"
            >
              <div className="grid gap-1.5">
                <Label htmlFor={`tax-name-${index}`}>Name</Label>
                <Input
                  id={`tax-name-${index}`}
                  value={row.name}
                  placeholder="GST"
                  maxLength={40}
                  onChange={(event) => update(index, 'name', event.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`tax-rate-${index}`}>Rate</Label>
                <div className="relative">
                  <Input
                    id={`tax-rate-${index}`}
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={row.rate}
                    placeholder="0"
                    onChange={(event) => update(index, 'rate', event.target.value)}
                    className="pr-7 text-right"
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
                    %
                  </span>
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`tax-reg-${index}`}>Registration number</Label>
                <Input
                  id={`tax-reg-${index}`}
                  value={row.registrationNumber}
                  placeholder="Optional"
                  maxLength={60}
                  onChange={(event) => update(index, 'registrationNumber', event.target.value)}
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${row.name || 'this tax'}`}
                onClick={() => setRows((current) => current.filter((_, i) => i !== index))}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </Button>
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={rows.length >= MAX_TAX_COMPONENTS}
              onClick={() =>
                setRows((current) => [...current, { name: '', rate: '', registrationNumber: '' }])
              }
            >
              <Plus className="h-4 w-4" aria-hidden />
              Add tax
            </Button>
            {rows.length > 0 && (
              <p className="text-sm">
                <span className="text-muted-foreground">Combined rate: </span>
                <span className="font-semibold tabular-nums">
                  {combined === null ? '—' : `${combined}%`}
                </span>
              </p>
            )}
          </div>

          {(error || (problem && rows.some((row) => row.name || row.rate))) && (
            <p role="alert" className="text-xs text-destructive-text">
              {error ?? problem}
            </p>
          )}
        </div>
      </ReadOnlyWrapper>

      <SaveButton>
        <Separator />
        <Button type="button" onClick={save} disabled={saving}>
          {saving ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Save className="mr-2 h-4 w-4" />
          )}
          Save taxes
        </Button>
      </SaveButton>
    </AppCard>
  )
}
