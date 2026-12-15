'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DateInput } from '@/components/ui/date-input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Check, CreditCard, Loader2, Plus, Trash2, X } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useFormatCurrency } from '@/components/currency-settings-context'
import { useFormatDate } from '@/lib/use-format-date'
import { toDateInputValue } from '@/lib/format'
import { Money } from '@/lib/money'
import { paymentStatusColors, paymentStatusLabels } from './types'
import type { Payment } from './types'

interface PaymentsSectionProps {
  payments: Payment[]
  paymentStatus: string
  manuallyPaid: boolean
  totalPaid: number
  displayTotal: number
  balanceDue: number
  currencyCode: string
  onCreatePayment: (data: {
    amount: number
    date: string
    method: string
    note?: string
  }) => Promise<boolean>
  onDeletePayment: (id: string) => void
  onTogglePaid: () => void
  paymentLoading: boolean
  deletingPayment: string | null
  /** True for cancelled invoices, hiding payment recording actions. */
  cancelled?: boolean
  /**
   * Settles the invoice for less than its total ("Accept less"): the amount
   * the customer paid becomes the new total (via fixed discount) and any unpaid
   * portion is recorded as a payment. Omit when locked so the link is hidden.
   *
   * Adapted from TorqVoice PR #714 (Elastic License 2.0).
   */
  onAcceptLess?: (data: {
    amount: number
    date: string
    method: string
    note?: string
  }) => Promise<boolean>
}

const roundMoney = (val: string | number) => {
  const n = Number(val)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0
}

export function PaymentsSection({
  payments,
  paymentStatus,
  manuallyPaid,
  totalPaid,
  displayTotal,
  balanceDue,
  currencyCode,
  onCreatePayment,
  onDeletePayment,
  onTogglePaid,
  paymentLoading,
  deletingPayment,
  cancelled = false,
  onAcceptLess,
}: PaymentsSectionProps) {
  const formatCurrency = useFormatCurrency()
  const t = useTranslations('service.payments')
  const tc = useTranslations('common.buttons')
  const [showForm, setShowForm] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState('other')
  const [paymentDate, setPaymentDate] = useState(toDateInputValue())
  const [showAcceptLess, setShowAcceptLess] = useState(false)
  const [acceptAmount, setAcceptAmount] = useState('')
  const [acceptError, setAcceptError] = useState<string | null>(null)
  const { formatDate } = useFormatDate()
  const formRef = useRef<HTMLDivElement>(null)
  const recorded = Money.sum(payments.map((p) => Money.fromNumber(p.amount)))
    .round(2)
    .toNumber()

  const handleSubmit = async () => {
    if (!formRef.current) return
    const amount = formRef.current.querySelector<HTMLInputElement>('[name="paymentAmount"]')
    const date = formRef.current.querySelector<HTMLInputElement>('[name="paymentDate"]')
    const note = formRef.current.querySelector<HTMLInputElement>('[name="paymentNote"]')
    if (!amount?.value || Number(amount.value) <= 0) return
    const success = await onCreatePayment({
      amount: Number(amount.value),
      date: date?.value || new Date().toISOString(),
      method: paymentMethod,
      note: note?.value || undefined,
    })
    if (success) {
      setShowForm(false)
      setPaymentMethod('other')
    }
  }

  const openAcceptLess = () => {
    setShowForm(false)
    setAcceptError(null)
    setAcceptAmount('')
    setShowAcceptLess(true)
  }

  const closeAcceptLess = () => {
    setShowAcceptLess(false)
    setAcceptError(null)
  }

  const accepted = roundMoney(acceptAmount)
  const acceptValid = accepted > 0 && accepted < displayTotal && accepted >= recorded
  const settled = paymentStatus === 'paid' || manuallyPaid

  const handleAcceptLess = async () => {
    if (!onAcceptLess) return
    if (!(accepted > 0)) return
    if (accepted >= displayTotal) {
      setAcceptError(
        t('acceptLess.notLess', { amount: formatCurrency(displayTotal, currencyCode) })
      )
      return
    }
    if (accepted < recorded) {
      setAcceptError(t('acceptLess.belowPaid', { amount: formatCurrency(recorded, currencyCode) }))
      return
    }
    const success = await onAcceptLess({
      amount: accepted,
      date: paymentDate || new Date().toISOString(),
      method: paymentMethod,
    })
    if (success) {
      closeAcceptLess()
      setPaymentMethod('other')
    }
  }

  const acceptLessLink =
    !cancelled && !settled && onAcceptLess && !showAcceptLess && displayTotal > 0 ? (
      <button
        type="button"
        className="self-center text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        onClick={openAcceptLess}
        data-testid="accept-less-link"
      >
        {t('acceptLess.link')}
      </button>
    ) : null

  return (
    <TooltipProvider>
      <div className="rounded-lg border p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <CreditCard className="h-3.5 w-3.5" />
              {t('title')}
            </h3>
            <Badge
              variant="outline"
              className={`text-xs ${paymentStatusColors[paymentStatus] || ''}`}
            >
              {paymentStatusLabels[paymentStatus] || 'Unpaid'}
            </Badge>
          </div>
          {!cancelled && (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                disabled={paymentLoading}
                onClick={onTogglePaid}
              >
                {paymentLoading ? (
                  <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                ) : manuallyPaid ? (
                  <X className="mr-1 h-3 w-3" />
                ) : (
                  <Check className="mr-1 h-3 w-3" />
                )}
                {manuallyPaid ? t('markUnpaid') : t('markPaid')}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  setShowForm(!showForm)
                  setShowAcceptLess(false)
                }}
              >
                <Plus className="mr-1 h-3 w-3" />
                {t('recordPayment')}
              </Button>
            </div>
          )}
        </div>

        <div className="space-y-3">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">{t('totalPaid')}</span>
            <span className="font-medium">
              {formatCurrency(totalPaid, currencyCode)} /{' '}
              {formatCurrency(displayTotal, currencyCode)}
            </span>
          </div>

          {showForm && (
            <div ref={formRef} className="space-y-3 rounded-lg border p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="paymentAmount" className="text-xs">
                    {t('amount')}
                  </Label>
                  <Input
                    id="paymentAmount"
                    name="paymentAmount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    defaultValue={balanceDue > 0 ? balanceDue.toFixed(2) : ''}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="paymentDate" className="text-xs">
                    {t('date')}
                  </Label>
                  <DateInput
                    id="paymentDate"
                    name="paymentDate"
                    value={paymentDate}
                    onChange={setPaymentDate}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="paymentssection-select-1" className="text-xs">
                    {t('method')}
                  </Label>
                  <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                    <SelectTrigger id="paymentssection-select-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">{t('methodOptions.cash')}</SelectItem>
                      <SelectItem value="card">{t('methodOptions.card')}</SelectItem>
                      <SelectItem value="transfer">{t('methodOptions.transfer')}</SelectItem>
                      <SelectItem value="other">{t('methodOptions.other')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="paymentNote" className="text-xs">
                    {t('note')}
                  </Label>
                  <Input id="paymentNote" name="paymentNote" placeholder={t('notePlaceholder')} />
                </div>
              </div>
              <div className="flex gap-2">
                <Button type="button" size="sm" disabled={paymentLoading} onClick={handleSubmit}>
                  {paymentLoading && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                  {t('savePayment')}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowForm(false)}>
                  {tc('cancel')}
                </Button>
              </div>
            </div>
          )}

          {!cancelled && !settled && !showForm && showAcceptLess && (
            <div
              className="@container space-y-3 rounded-lg border border-dashed p-3"
              data-testid="accept-less-form"
              onInput={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
                  e.preventDefault()
                  if (!paymentLoading) void handleAcceptLess()
                }
              }}
            >
              <p className="text-xs text-muted-foreground">{t('acceptLess.intro')}</p>
              <div className="grid gap-3 @xs:grid-cols-2">
                <div className="space-y-1 @xs:col-span-2">
                  <Label htmlFor="acceptLessAmount" className="text-xs">
                    {t('acceptLess.amount')}
                  </Label>
                  <Input
                    id="acceptLessAmount"
                    name="acceptLessAmount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    autoFocus
                    value={acceptAmount}
                    onChange={(e) => {
                      setAcceptAmount(e.target.value)
                      setAcceptError(null)
                    }}
                    aria-invalid={acceptError ? true : undefined}
                    aria-describedby={acceptError ? 'acceptLessAmountError' : undefined}
                  />
                  {recorded > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {t('acceptLess.alreadyPaid', {
                        amount: formatCurrency(recorded, currencyCode),
                      })}
                    </p>
                  )}
                  {acceptError && (
                    <p id="acceptLessAmountError" role="alert" className="text-xs text-destructive">
                      {acceptError}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="acceptLessDate" className="text-xs">
                    {t('date')}
                  </Label>
                  <DateInput
                    id="acceptLessDate"
                    name="acceptLessDate"
                    value={paymentDate}
                    onChange={setPaymentDate}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="acceptless-select-method" className="text-xs">
                    {t('method')}
                  </Label>
                  <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                    <SelectTrigger id="acceptless-select-method">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">{t('methodOptions.cash')}</SelectItem>
                      <SelectItem value="card">{t('methodOptions.card')}</SelectItem>
                      <SelectItem value="transfer">{t('methodOptions.transfer')}</SelectItem>
                      <SelectItem value="other">{t('methodOptions.other')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {acceptValid && (
                <p className="text-xs text-muted-foreground" data-testid="accept-less-preview">
                  {t('acceptLess.preview', {
                    discount: formatCurrency(
                      Money.fromNumber(displayTotal)
                        .subtract(Money.fromNumber(accepted))
                        .round(2)
                        .toNumber(),
                      currencyCode
                    ),
                    payment: formatCurrency(
                      Money.fromNumber(accepted)
                        .subtract(Money.fromNumber(recorded))
                        .round(2)
                        .toNumber(),
                      currencyCode
                    ),
                  })}
                </p>
              )}
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={paymentLoading || !(accepted > 0)}
                  onClick={handleAcceptLess}
                >
                  {paymentLoading && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                  {accepted > 0
                    ? t('acceptLess.confirm', { amount: formatCurrency(accepted, currencyCode) })
                    : t('acceptLess.link')}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={closeAcceptLess}>
                  {tc('cancel')}
                </Button>
              </div>
            </div>
          )}

          {!showForm && !showAcceptLess && acceptLessLink && (
            <div className="flex justify-end">{acceptLessLink}</div>
          )}

          {payments.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="pb-1.5 font-medium">{t('date')}</th>
                    <th className="pb-1.5 text-right font-medium">{t('amount')}</th>
                    <th className="pb-1.5 font-medium">{t('method')}</th>
                    <th className="pb-1.5 font-medium">{t('note')}</th>
                    <th className="pb-1.5 w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {payments.map((payment) => (
                    <tr key={payment.id}>
                      <td className="py-1.5">{formatDate(new Date(payment.date))}</td>
                      <td className="py-1.5 text-right font-medium">
                        {formatCurrency(payment.amount, currencyCode)}
                      </td>
                      <td className="py-1.5">
                        <Badge variant="outline" className="text-xs capitalize">
                          {payment.method}
                        </Badge>
                      </td>
                      <td className="py-1.5 text-muted-foreground">{payment.note || '-'}</td>
                      <td className="py-1.5">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-muted-foreground hover:text-destructive-text"
                              disabled={deletingPayment === payment.id}
                              onClick={() => onDeletePayment(payment.id)}
                              aria-label={tc('delete')}
                            >
                              {deletingPayment === payment.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Trash2 className="h-3 w-3" />
                              )}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>{tc('delete')}</TooltipContent>
                        </Tooltip>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </TooltipProvider>
  )
}
