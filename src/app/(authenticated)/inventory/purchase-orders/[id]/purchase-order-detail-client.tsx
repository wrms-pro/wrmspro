'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { ArrowLeft, Ban, PackageCheck, Send } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useConfirm } from '@/components/confirm-dialog'
import { formatCurrency, formatDate } from '@/lib/format'
import {
  cancelPurchaseOrder,
  receiveGoods,
  sendPurchaseOrder,
} from '@/features/inventory/Actions/purchaseOrderActions'
import { PO_STATUS_VARIANT, type PurchaseOrderStatus } from '../po-status'
import { useDateSettings } from '@/components/date-settings-context'

type Line = {
  id: string
  description: string
  quantity: string
  unitCost: string
  lineTotal: string
  receivedQty: string
  partName: string | null
}

export type PurchaseOrderDetail = {
  id: string
  poNumber: string | null
  status: string
  notes: string | null
  supplierName: string
  supplierEmail: string | null
  supplierPhone: string | null
  orderedAt: string | null
  expectedAt: string | null
  receivedAt: string | null
  subtotal: string
  totalAmount: string
  lines: Line[]
}

/** What is still owed on a line, as a number for display only. */
function outstanding(line: Line): number {
  return Math.max(0, Number(line.quantity) - Number(line.receivedQty))
}

export function PurchaseOrderDetailClient({
  order,
  currencyCode,
}: {
  order: PurchaseOrderDetail
  currencyCode: string
}) {
  const { dateFormat, timezone } = useDateSettings()
  const t = useTranslations('inventory.purchaseOrders')
  const tButtons = useTranslations('common.buttons')
  const router = useRouter()
  const confirm = useConfirm()

  const [busy, setBusy] = useState(false)
  const [receiving, setReceiving] = useState(false)
  const [receipts, setReceipts] = useState<Record<string, string>>({})

  const isDraft = order.status === 'draft'
  const canReceive = order.status === 'sent' || order.status === 'partial'

  async function onSend() {
    setBusy(true)
    try {
      const result = await sendPurchaseOrder(order.id)
      if (!result.success) {
        toast.error(result.error || t('sendFailed'))
        return
      }
      toast.success(t('sent'))
      router.refresh()
    } finally {
      setBusy(false)
    }
  }

  async function onCancel() {
    const ok = await confirm({
      title: t('cancelTitle'),
      description: t('cancelBody'),
      confirmLabel: t('cancelConfirm'),
      destructive: true,
    })
    if (!ok) return
    setBusy(true)
    try {
      const result = await cancelPurchaseOrder(order.id)
      if (!result.success) {
        toast.error(result.error || t('cancelFailed'))
        return
      }
      toast.success(t('cancelled'))
      router.refresh()
    } finally {
      setBusy(false)
    }
  }

  function openReceive() {
    // Pre-filled with what is still owed, which is what arrives most of the
    // time. A short delivery is then one edit rather than every line typed.
    const next: Record<string, string> = {}
    for (const line of order.lines) {
      const left = outstanding(line)
      next[line.id] = left > 0 ? String(left) : '0'
    }
    setReceipts(next)
    setReceiving(true)
  }

  async function onReceive() {
    setBusy(true)
    try {
      const result = await receiveGoods({
        purchaseOrderId: order.id,
        lines: order.lines
          .map((line) => ({ lineId: line.id, receivedQty: receipts[line.id] ?? '0' }))
          .filter((l) => Number(l.receivedQty) > 0),
      })
      if (!result.success) {
        // The server refuses an over-receipt with the exact figures in the
        // message, which is more useful than anything this component could say.
        toast.error(result.error || t('receiveFailed'))
        return
      }
      toast.success(t('received'))
      setReceiving(false)
      router.refresh()
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/inventory/purchase-orders">
            <ArrowLeft className="mr-2 h-4 w-4" />
            {t('backToList')}
          </Link>
        </Button>
        <div className="ml-auto flex flex-wrap gap-2">
          {isDraft && (
            <Button onClick={onSend} disabled={busy}>
              <Send className="mr-2 h-4 w-4" />
              {t('send')}
            </Button>
          )}
          {canReceive && (
            <Button onClick={openReceive} disabled={busy}>
              <PackageCheck className="mr-2 h-4 w-4" />
              {t('receive')}
            </Button>
          )}
          {order.status !== 'cancelled' && order.status !== 'received' && (
            <Button variant="outline" onClick={onCancel} disabled={busy}>
              <Ban className="mr-2 h-4 w-4" />
              {t('cancelOrder')}
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <CardTitle>
              {order.poNumber || order.id.slice(-8).toUpperCase()} — {order.supplierName}
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              {order.supplierEmail || order.supplierPhone || t('noSupplierContact')}
            </p>
          </div>
          <Badge variant={PO_STATUS_VARIANT[order.status as PurchaseOrderStatus]}>
            {t(`status.${order.status}` as 'status.draft')}
          </Badge>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div>
            <p className="text-xs text-muted-foreground">{t('ordered')}</p>
            <p>{order.orderedAt ? formatDate(order.orderedAt, dateFormat, timezone) : '—'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t('expected')}</p>
            <p>{order.expectedAt ? formatDate(order.expectedAt, dateFormat, timezone) : '—'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t('receivedAt')}</p>
            <p>{order.receivedAt ? formatDate(order.receivedAt, dateFormat, timezone) : '—'}</p>
          </div>
          {order.notes && (
            <div className="sm:col-span-3">
              <p className="text-xs text-muted-foreground">{t('notes')}</p>
              <p className="whitespace-pre-line">{order.notes}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('description')}</TableHead>
              <TableHead className="text-right">{t('ordered')}</TableHead>
              <TableHead className="text-right">{t('receivedQty')}</TableHead>
              <TableHead className="text-right">{t('unitCost')}</TableHead>
              <TableHead className="text-right">{t('lineTotal')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {order.lines.map((line) => (
              <TableRow key={line.id}>
                <TableCell>
                  {line.description}
                  {line.partName && (
                    <span className="ml-2 text-xs text-muted-foreground">({line.partName})</span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">{line.quantity}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {line.receivedQty}
                  {outstanding(line) > 0 && order.status !== 'cancelled' && (
                    <span className="ml-2 text-xs text-muted-foreground">
                      {t('outstanding', { qty: outstanding(line) })}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCurrency(Number(line.unitCost), currencyCode)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCurrency(Number(line.lineTotal), currencyCode)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <div className="flex justify-end border-t p-4">
          <div className="text-right">
            <p className="text-xs text-muted-foreground">{t('total')}</p>
            <p className="text-lg font-medium tabular-nums">
              {formatCurrency(Number(order.totalAmount), currencyCode)}
            </p>
          </div>
        </div>
      </div>

      <Dialog open={receiving} onOpenChange={setReceiving}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('receiveTitle')}</DialogTitle>
            <DialogDescription>{t('receiveHint')}</DialogDescription>
          </DialogHeader>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('description')}</TableHead>
                  <TableHead className="w-32 text-right">{t('outstandingHeader')}</TableHead>
                  <TableHead className="w-32 text-right">{t('receivingNow')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {order.lines.map((line) => (
                  <TableRow key={line.id}>
                    <TableCell>{line.description}</TableCell>
                    <TableCell className="text-right tabular-nums">{outstanding(line)}</TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        step="0.0001"
                        min="0"
                        className="text-right"
                        aria-label={t('receivingNow')}
                        value={receipts[line.id] ?? '0'}
                        onChange={(e) =>
                          setReceipts({ ...receipts, [line.id]: e.target.value })
                        }
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReceiving(false)}>
              {tButtons('cancel')}
            </Button>
            <Button onClick={onReceive} disabled={busy}>
              {busy ? t('saving') : t('confirmReceipt')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
