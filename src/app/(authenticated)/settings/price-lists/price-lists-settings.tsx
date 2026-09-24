'use client'

import { useState } from 'react'
import { TableActionsHead } from '@/components/table-actions-head'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Pencil, Plus, Tags, Trash2 } from 'lucide-react'

import { AppCard } from '@/components/app-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useConfirm } from '@/components/confirm-dialog'
import {
  createPriceList,
  deletePriceList,
  getPriceList,
  updatePriceList,
} from '@/features/customers/Actions/priceListActions'

export type PriceListRow = {
  id: string
  name: string
  partsDiscountPercent: string
  laborRate: string | null
  notes: string | null
  customerCount: number
  itemCount: number
}

export type PartOption = {
  id: string
  name: string
  partNumber: string | null
  sellPrice: string
}

type DraftItem = { inventoryPartId: string; unitPrice: string }

type Draft = {
  id?: string
  name: string
  partsDiscountPercent: string
  laborRate: string
  notes: string
  items: DraftItem[]
}

const EMPTY: Draft = {
  name: '',
  partsDiscountPercent: '0',
  laborRate: '',
  notes: '',
  items: [],
}

export function PriceListsSettings({
  lists,
  parts,
  partsTruncated,
}: {
  lists: PriceListRow[]
  parts: PartOption[]
  partsTruncated: boolean
}) {
  const t = useTranslations('settings.priceLists')
  const tButtons = useTranslations('common.buttons')
  const router = useRouter()
  const confirm = useConfirm()

  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)

  async function openEdit(row: PriceListRow) {
    // The items are fetched on demand: the list page shows a count, and most
    // lists have none at all.
    const result = await getPriceList(row.id)
    if (!result.success || !result.data) {
      toast.error(result.error || t('loadFailed'))
      return
    }
    setDraft({
      id: row.id,
      name: result.data.name,
      partsDiscountPercent: result.data.partsDiscountPercent.toString(),
      laborRate: result.data.laborRate ? result.data.laborRate.toString() : '',
      notes: result.data.notes ?? '',
      items: result.data.items.map((item) => ({
        inventoryPartId: item.inventoryPartId,
        unitPrice: item.unitPrice.toString(),
      })),
    })
  }

  async function save() {
    if (!draft) return
    setSaving(true)
    try {
      const payload = {
        ...(draft.id ? { id: draft.id } : {}),
        name: draft.name,
        partsDiscountPercent: draft.partsDiscountPercent || 0,
        // Empty means "no override", which is not the same as a rate of zero.
        laborRate: draft.laborRate.trim() === '' ? null : draft.laborRate,
        notes: draft.notes,
        items: draft.items.filter((item) => item.inventoryPartId),
      }
      const result = draft.id ? await updatePriceList(payload) : await createPriceList(payload)
      if (!result.success) {
        toast.error(result.error || t('saveFailed'))
        return
      }
      toast.success(draft.id ? t('updated') : t('created'))
      setDraft(null)
      router.refresh()
    } finally {
      setSaving(false)
    }
  }

  async function onDelete(row: PriceListRow) {
    const ok = await confirm({
      title: t('deleteTitle'),
      description: t('deleteBody', { name: row.name }),
      confirmLabel: tButtons('delete'),
      destructive: true,
    })
    if (!ok) return
    const result = await deletePriceList(row.id)
    if (!result.success) {
      toast.error(result.error || t('deleteFailed'))
      return
    }
    toast.success(t('deleted'))
    router.refresh()
  }

  /** Parts not already on the draft, so the same part cannot be added twice. */
  const availableParts = parts.filter(
    (part) => !draft?.items.some((item) => item.inventoryPartId === part.id)
  )

  return (
    <>
      <AppCard
        icon={Tags}
        title={t('title')}
        description={t('description')}
        action={
          <Button onClick={() => setDraft({ ...EMPTY, items: [] })}>
            <Plus className="mr-2 h-4 w-4" />
            {t('add')}
          </Button>
        }
      >
        {lists.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('name')}</TableHead>
                  <TableHead className="text-right">{t('partsDiscount')}</TableHead>
                  <TableHead className="text-right">{t('laborRate')}</TableHead>
                  <TableHead className="text-right">{t('agreedPrices')}</TableHead>
                  <TableHead className="text-right">{t('customers')}</TableHead>
                  <TableActionsHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {lists.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">
                      {row.name}
                      {row.notes && (
                        <p className="text-xs text-muted-foreground">{row.notes}</p>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {Number(row.partsDiscountPercent) > 0
                        ? `${Number(row.partsDiscountPercent)}%`
                        : '—'}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.laborRate ?? '—'}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.itemCount > 0 ? row.itemCount : '—'}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.customerCount > 0 ? (
                        <Badge variant="secondary">{row.customerCount}</Badge>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t('editList', { name: row.name })}
                        onClick={() => openEdit(row)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t('deleteList', { name: row.name })}
                        onClick={() => onDelete(row)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </AppCard>

      <Dialog open={draft !== null} onOpenChange={(open) => !open && setDraft(null)}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft?.id ? t('editTitle') : t('addTitle')}</DialogTitle>
            <DialogDescription>{t('formHint')}</DialogDescription>
          </DialogHeader>

          {draft && (
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="pl-name">{t('name')}</Label>
                <Input
                  id="pl-name"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder={t('namePlaceholder')}
                  autoFocus
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="pl-discount">{t('partsDiscount')}</Label>
                  <Input
                    id="pl-discount"
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={draft.partsDiscountPercent}
                    onChange={(e) =>
                      setDraft({ ...draft, partsDiscountPercent: e.target.value })
                    }
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="pl-labor">{t('laborRate')}</Label>
                  <Input
                    id="pl-labor"
                    type="number"
                    min="0"
                    step="0.01"
                    value={draft.laborRate}
                    onChange={(e) => setDraft({ ...draft, laborRate: e.target.value })}
                    placeholder={t('laborRatePlaceholder')}
                  />
                  <p className="text-xs text-muted-foreground">{t('laborRateHint')}</p>
                </div>
              </div>

              <div className="grid gap-2">
                <Label>{t('agreedPrices')}</Label>
                <p className="text-xs text-muted-foreground">{t('agreedPricesHint')}</p>
                {draft.items.length > 0 && (
                  <div className="rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t('part')}</TableHead>
                          <TableHead className="w-32 text-right">{t('normalPrice')}</TableHead>
                          <TableHead className="w-32 text-right">{t('agreedPrice')}</TableHead>
                          <TableActionsHead className="w-10" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {draft.items.map((item) => {
                          const part = parts.find((p) => p.id === item.inventoryPartId)
                          return (
                            <TableRow key={item.inventoryPartId}>
                              <TableCell>
                                {part?.name ?? t('unknownPart')}
                                {part?.partNumber && (
                                  <span className="ml-2 text-xs text-muted-foreground">
                                    {part.partNumber}
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="text-right tabular-nums text-muted-foreground">
                                {part ? Number(part.sellPrice).toFixed(2) : '—'}
                              </TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  className="text-right"
                                  aria-label={t('agreedPrice')}
                                  value={item.unitPrice}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      items: draft.items.map((i) =>
                                        i.inventoryPartId === item.inventoryPartId
                                          ? { ...i, unitPrice: e.target.value }
                                          : i
                                      ),
                                    })
                                  }
                                />
                              </TableCell>
                              <TableCell>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={t('removePart')}
                                  onClick={() =>
                                    setDraft({
                                      ...draft,
                                      items: draft.items.filter(
                                        (i) => i.inventoryPartId !== item.inventoryPartId
                                      ),
                                    })
                                  }
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}

                <Select
                  value=""
                  onValueChange={(partId) => {
                    const part = parts.find((p) => p.id === partId)
                    setDraft({
                      ...draft,
                      items: [
                        ...draft.items,
                        // Seeded with the normal price so the field starts at
                        // something meaningful rather than at zero, which would
                        // read as "free" if someone saved without editing it.
                        { inventoryPartId: partId, unitPrice: part?.sellPrice ?? '0' },
                      ],
                    })
                  }}
                >
                  <SelectTrigger aria-label={t('addPart')}>
                    <SelectValue placeholder={t('addPart')} />
                  </SelectTrigger>
                  <SelectContent>
                    {availableParts.map((part) => (
                      <SelectItem key={part.id} value={part.id}>
                        {part.name}
                        {part.partNumber ? ` · ${part.partNumber}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {partsTruncated && (
                  <p className="text-xs text-muted-foreground">{t('partsTruncated')}</p>
                )}
              </div>

              <div className="grid gap-2">
                <Label htmlFor="pl-notes">{t('notes')}</Label>
                <Textarea
                  id="pl-notes"
                  rows={2}
                  value={draft.notes}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)}>
              {tButtons('cancel')}
            </Button>
            <Button onClick={save} disabled={saving || !draft?.name.trim()}>
              {saving ? t('saving') : tButtons('save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
