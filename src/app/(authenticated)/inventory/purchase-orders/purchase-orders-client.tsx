'use client'

import { useCallback, useState, useTransition } from 'react'
import { TableActionsHead } from '@/components/table-actions-head'
import Link from 'next/link'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Plus, Trash2 } from 'lucide-react'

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
import { DataTablePagination } from '@/components/data-table-pagination'
import { formatCurrency, formatDate } from '@/lib/format'
import { createPurchaseOrder } from '@/features/inventory/Actions/purchaseOrderActions'
import { PO_STATUS_VARIANT, type PurchaseOrderStatus } from './po-status'
import { useDateSettings } from '@/components/date-settings-context'

export type PurchaseOrderRow = {
  id: string
  poNumber: string | null
  status: string
  supplierName: string
  supplierId: string
  expectedAt: string | null
  orderedAt: string | null
  totalAmount: string
  lineCount: number
}

type DraftLine = { description: string; quantity: string; unitCost: string }

const EMPTY_LINE: DraftLine = { description: '', quantity: '', unitCost: '' }

// Mirrors poLineSchema in purchaseOrderActions -- the server is the authority,
// these only stop the operator typing past the limit in the first place.
const MAX_QUANTITY = 1_000_000
const MAX_UNIT_COST = 10_000_000

/**
 * A number input under the pointer steals the scroll wheel.
 *
 * Scrolling a long purchase order with the cursor over a quantity silently
 * increments it -- the operator sees a figure they never typed and has no
 * reason to suspect the page changed it. Blurring on wheel gives the scroll
 * back to the dialog.
 */
function releaseWheel(e: React.WheelEvent<HTMLInputElement>) {
  e.currentTarget.blur()
}

export function PurchaseOrdersClient({
  orders,
  total,
  page,
  pageSize,
  status,
  suppliers,
  currencyCode,
}: {
  orders: PurchaseOrderRow[]
  total: number
  page: number
  pageSize: number
  status: string
  suppliers: { id: string; name: string }[]
  currencyCode: string
}) {
  const { dateFormat, timezone } = useDateSettings()
  const t = useTranslations('inventory.purchaseOrders')
  const tButtons = useTranslations('common.buttons')
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [pending, startTransition] = useTransition()

  const [creating, setCreating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [supplierId, setSupplierId] = useState('')
  const [notes, setNotes] = useState('')
  const [expectedAt, setExpectedAt] = useState('')
  const [lines, setLines] = useState<DraftLine[]>([{ ...EMPTY_LINE }])

  const navigate = useCallback(
    (next: Record<string, string | number | undefined>) => {
      const params = new URLSearchParams(searchParams.toString())
      for (const [key, value] of Object.entries(next)) {
        if (value === undefined || value === '') params.delete(key)
        else params.set(key, String(value))
      }
      startTransition(() => router.push(`${pathname}?${params.toString()}`))
    },
    [pathname, router, searchParams]
  )

  function resetForm() {
    setSupplierId('')
    setNotes('')
    setExpectedAt('')
    setLines([{ ...EMPTY_LINE }])
  }

  const draftTotal = lines.reduce((sum, line) => {
    const qty = Number(line.quantity)
    const cost = Number(line.unitCost)
    if (!Number.isFinite(qty) || !Number.isFinite(cost)) return sum
    return sum + qty * cost
  }, 0)

  async function save() {
    setSaving(true)
    try {
      const result = await createPurchaseOrder({
        supplierId,
        notes: notes.trim() || undefined,
        expectedAt: expectedAt ? new Date(expectedAt) : null,
        lines: lines
          .filter((l) => l.description.trim())
          .map((l) => ({
            description: l.description.trim(),
            quantity: l.quantity,
            unitCost: l.unitCost,
          })),
      })
      if (!result.success || !result.data) {
        toast.error(result.error || t('saveFailed'))
        return
      }
      toast.success(t('created'))
      setCreating(false)
      resetForm()
      router.push(`/inventory/purchase-orders/${result.data.id}`)
    } finally {
      setSaving(false)
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const canSave =
    supplierId !== '' && lines.some((l) => l.description.trim() !== '') && !saving

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={status || 'all'}
          onValueChange={(value) =>
            navigate({ status: value === 'all' ? undefined : value, page: undefined })
          }
        >
          <SelectTrigger aria-label={t('allStatuses')} className="w-48">
            <SelectValue placeholder={t('allStatuses')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('allStatuses')}</SelectItem>
            <SelectItem value="draft">{t('status.draft')}</SelectItem>
            <SelectItem value="sent">{t('status.sent')}</SelectItem>
            <SelectItem value="partial">{t('status.partial')}</SelectItem>
            <SelectItem value="received">{t('status.received')}</SelectItem>
            <SelectItem value="cancelled">{t('status.cancelled')}</SelectItem>
          </SelectContent>
        </Select>
        <Button
          className="ml-auto"
          onClick={() => setCreating(true)}
          disabled={suppliers.length === 0}
          title={suppliers.length === 0 ? t('needSupplier') : undefined}
        >
          <Plus className="mr-2 h-4 w-4" />
          {t('add')}
        </Button>
      </div>

      {suppliers.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {t('needSupplier')}{' '}
          <Link href="/inventory/suppliers" className="underline">
            {t('goToSuppliers')}
          </Link>
        </p>
      )}

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('number')}</TableHead>
              <TableHead>{t('supplier')}</TableHead>
              <TableHead>{t('statusLabel')}</TableHead>
              <TableHead className="text-right">{t('lines')}</TableHead>
              <TableHead className="text-right">{t('total')}</TableHead>
              <TableHead>{t('expected')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                  {t('empty')}
                </TableCell>
              </TableRow>
            ) : (
              orders.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium">
                    <Link href={`/inventory/purchase-orders/${row.id}`} className="hover:underline">
                      {row.poNumber || row.id.slice(-8).toUpperCase()}
                    </Link>
                  </TableCell>
                  <TableCell>{row.supplierName}</TableCell>
                  <TableCell>
                    <Badge variant={PO_STATUS_VARIANT[row.status as PurchaseOrderStatus]}>
                      {t(`status.${row.status}` as 'status.draft')}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{row.lineCount}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatCurrency(Number(row.totalAmount), currencyCode)}
                  </TableCell>
                  <TableCell>
                    {row.expectedAt ? formatDate(row.expectedAt, dateFormat, timezone) : '—'}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <DataTablePagination
        total={total}
        page={page}
        pageSize={pageSize}
        totalPages={totalPages}
        onNavigate={navigate}
      />

      <Dialog
        open={creating}
        onOpenChange={(open) => {
          setCreating(open)
          if (!open) resetForm()
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t('addTitle')}</DialogTitle>
            <DialogDescription>{t('addHint')}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="purchase-orders-client-select-1">{t('supplier')}</Label>
                <Select value={supplierId} onValueChange={setSupplierId}>
                  <SelectTrigger id="purchase-orders-client-select-1">
                    <SelectValue placeholder={t('selectSupplier')} />
                  </SelectTrigger>
                  <SelectContent>
                    {suppliers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="po-expected">{t('expected')}</Label>
                <Input
                  id="po-expected"
                  type="date"
                  value={expectedAt}
                  onChange={(e) => setExpectedAt(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-2">
              <Label>{t('lines')}</Label>
              <div className="overflow-x-auto rounded-md border">
                <Table className="min-w-[36rem]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('description')}</TableHead>
                      <TableHead className="w-28 text-right">{t('quantity')}</TableHead>
                      <TableHead className="w-36 text-right">{t('unitCost')}</TableHead>
                      <TableHead className="w-40 whitespace-nowrap text-right">
                        {t('lineTotal')}
                      </TableHead>
                      <TableActionsHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.map((line, index) => (
                      <TableRow key={index}>
                        <TableCell>
                          <Input
                            aria-label={t('description')}
                            value={line.description}
                            onChange={(e) =>
                              setLines(
                                lines.map((l, i) =>
                                  i === index ? { ...l, description: e.target.value } : l
                                )
                              )
                            }
                            placeholder={t('descriptionPlaceholder')}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            // "any" rather than a fixed step: quantity is
                            // Decimal(19,4), and a 0.0001 step makes the
                            // browser reject perfectly good typed values.
                            step="any"
                            min="0"
                            max={MAX_QUANTITY}
                            inputMode="decimal"
                            onWheel={releaseWheel}
                            className="text-right"
                            aria-label={t('quantity')}
                            value={line.quantity}
                            onChange={(e) =>
                              setLines(
                                lines.map((l, i) =>
                                  i === index ? { ...l, quantity: e.target.value } : l
                                )
                              )
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            step="any"
                            min="0"
                            max={MAX_UNIT_COST}
                            inputMode="decimal"
                            onWheel={releaseWheel}
                            className="text-right"
                            aria-label={t('unitCost')}
                            value={line.unitCost}
                            onChange={(e) =>
                              setLines(
                                lines.map((l, i) =>
                                  i === index ? { ...l, unitCost: e.target.value } : l
                                )
                              )
                            }
                          />
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">
                          {formatCurrency(
                            (Number(line.quantity) || 0) * (Number(line.unitCost) || 0),
                            currencyCode
                          )}
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={t('removeLine')}
                            disabled={lines.length === 1}
                            onClick={() => setLines(lines.filter((_, i) => i !== index))}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  onClick={() => setLines([...lines, { ...EMPTY_LINE }])}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  {t('addLine')}
                </Button>
                <p className="min-w-0 break-words text-right text-sm text-muted-foreground">
                  {/* Indicative only. The stored total is recomputed server-side
                      with Money, and this is a double — it can differ in the
                      last cent and must never be what gets saved. */}
                  {t('estimatedTotal', {
                    amount: formatCurrency(draftTotal, currencyCode),
                  })}
                </p>
              </div>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="po-notes">{t('notes')}</Label>
              <Textarea
                id="po-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)}>
              {tButtons('cancel')}
            </Button>
            <Button onClick={save} disabled={!canSave}>
              {saving ? t('saving') : tButtons('save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {pending && <span className="sr-only">{t('loading')}</span>}
    </>
  )
}
