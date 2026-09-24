'use client'

import { useState, useEffect, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DocsLink } from '@/components/docs-link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Check, ChevronsUpDown, Loader2, Settings } from 'lucide-react'
import { cn } from '@/lib/utils'
import Link from 'next/link'
import { toast } from 'sonner'
import { useServiceType } from '@/components/service-type-context'
import { createInspection } from '../Actions/inspectionActions'
import { getVehicles } from '@/features/vehicles/Actions/vehicleActions'

interface TemplateOption {
  id: string
  name: string
  isDefault: boolean
}

interface VehicleOption {
  id: string
  make: string
  model: string
  year: number
  licensePlate: string | null
}

export function NewInspectionDialog({
  open,
  onOpenChange,
  templates,
  preselectedVehicleId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  templates: TemplateOption[]
  preselectedVehicleId?: string
}) {
  const t = useTranslations("inspections.new");
  const router = useRouter()
  const serviceType = useServiceType()
  const [isPending, startTransition] = useTransition()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [vehicles, setVehicles] = useState<VehicleOption[]>([])
  const [loadingVehicles, setLoadingVehicles] = useState(false)
  const [vehiclesError, setVehiclesError] = useState(false)

  const defaultTemplate = templates.find((t) => t.isDefault)
  const [vehicleId, setVehicleId] = useState(preselectedVehicleId || '')
  const [templateId, setTemplateId] = useState(defaultTemplate?.id || '')
  const [mileage, setMileage] = useState('')
  const [vehiclePopoverOpen, setVehiclePopoverOpen] = useState(false)

  useEffect(() => {
    if (open && vehicles.length === 0) {
      setLoadingVehicles(true)
      setVehiclesError(false)
      // A failed load used to leave an empty picker and a disabled button
      // with nothing to say why (tester report issue 12).
      getVehicles().then((result) => {
        if (!result.success) setVehiclesError(true)
        if (result.success && result.data) {
          setVehicles(
            result.data.map((v) => ({
              id: v.id,
              make: v.make,
              model: v.model,
              year: v.year,
              licensePlate: v.licensePlate,
            }))
          )
        }
        setLoadingVehicles(false)
      }).catch(() => {
        setVehiclesError(true)
        setLoadingVehicles(false)
      })
    }
  }, [open, vehicles.length])

  useEffect(() => {
    if (open) {
      setVehicleId(preselectedVehicleId || '')
      setTemplateId(defaultTemplate?.id || '')
      setMileage('')
    }
  }, [open, preselectedVehicleId, defaultTemplate?.id])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)
    try {
      const result = await createInspection({
        vehicleId,
        templateId,
        mileage: mileage ? parseInt(mileage, 10) : undefined,
      })

      if (result.success && result.data) {
        toast.success('Inspection created')
        onOpenChange(false)
        startTransition(() => {
          router.push(`/inspections/${result.data?.id}`)
        })
      } else {
        toast.error(result.error || 'Failed to create inspection')
        setIsSubmitting(false)
      }
    } catch (error: any) {
      toast.error(error.message || 'An unexpected error occurred')
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DocsLink href="/docs/features/inspections" variant="hint" className="self-start" />
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>{t("vehicle")}</Label>
            {loadingVehicles ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t("loadingVehicles")}
              </div>
            ) : (
              <Popover open={vehiclePopoverOpen} onOpenChange={setVehiclePopoverOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox" aria-label={t("vehicle")}
                    aria-expanded={vehiclePopoverOpen}
                    className="w-full justify-between font-normal"
                  >
                    {vehicleId
                      ? (() => {
                          const v = vehicles.find((v) => v.id === vehicleId)
                          return v
                            ? `${v.year} ${v.make} ${v.model}${v.licensePlate ? ` (${v.licensePlate})` : ''}`
                            : 'Select vehicle'
                        })()
                      : 'Select vehicle'}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                  <Command>
                    <CommandInput placeholder={t("searchVehicles")} />
                    <CommandList>
                      <CommandEmpty>{t("noVehicles")}</CommandEmpty>
                      <CommandGroup>
                        {vehicles.map((v) => {
                          const label = `${v.year} ${v.make} ${v.model}${v.licensePlate ? ` (${v.licensePlate})` : ''}`
                          return (
                            <CommandItem
                              key={v.id}
                              value={label}
                              onSelect={() => {
                                setVehicleId(v.id)
                                setVehiclePopoverOpen(false)
                              }}
                            >
                              <Check
                                className={cn(
                                  'mr-2 h-4 w-4',
                                  vehicleId === v.id ? 'opacity-100' : 'opacity-0'
                                )}
                              />
                              {label}
                            </CommandItem>
                          )
                        })}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            )}
            {vehiclesError && (
              <p role="alert" className="text-xs text-destructive-text">
                {t("loadVehiclesFailed")}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="newinspectiondialog-select-1">{t("template")}</Label>
              <Link
                href="/settings/templates?tab=inspections"
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => onOpenChange(false)}
              >
                <Settings className="h-3 w-3" />
                {t("manageTemplates")}
              </Link>
            </div>
            <Select value={templateId} onValueChange={setTemplateId} required>
              <SelectTrigger id="newinspectiondialog-select-1">
                <SelectValue placeholder={t("selectTemplate")} />
              </SelectTrigger>
              <SelectContent>
                {templates.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                    {t.isDefault ? ' (Default)' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {templates.length === 0 && (
              <p role="status" className="text-xs text-muted-foreground">
                {t("noTemplates")}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label>{serviceType === 'marine' ? 'Engine Hours' : 'Mileage'} (optional)</Label>
            <Input
              type="number"
              value={mileage}
              onChange={(e) => setMileage(e.target.value)}
              placeholder={serviceType === 'marine' ? 'Current engine hours' : 'Current mileage'}
              min={0}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={isSubmitting || isPending || !vehicleId || !templateId}>
              {(isSubmitting || isPending) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Start Inspection
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
