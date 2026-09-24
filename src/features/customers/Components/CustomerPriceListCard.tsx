'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import Link from 'next/link'
import { Tags } from 'lucide-react'

import { AppCard } from '@/components/app-card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { setCustomerPriceList } from '@/features/customers/Actions/priceListActions'

/**
 * Which price list this customer buys on.
 *
 * Deliberately here and not in the create/edit dialog: putting an account on a
 * pricing agreement is an act with consequences for every future job, not a
 * field you fill in while first typing someone's name. It also keeps one
 * writer for the column — `setCustomerPriceList` — rather than a second path
 * through the customer form.
 */
export function CustomerPriceListCard({
  customerId,
  priceListId,
  lists,
}: {
  customerId: string
  priceListId: string | null
  lists: { id: string; name: string }[]
}) {
  const t = useTranslations('settings.priceLists')
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [value, setValue] = useState(priceListId ?? 'none')

  // Nothing to choose from, and nothing useful to say about it. The settings
  // page is where lists get created; a card offering an empty dropdown on
  // every customer would be noise on the overwhelming majority of them.
  if (lists.length === 0 && !priceListId) return null

  function change(next: string) {
    const previous = value
    setValue(next)
    startTransition(async () => {
      const result = await setCustomerPriceList({
        customerId,
        priceListId: next === 'none' ? null : next,
      })
      if (!result.success) {
        setValue(previous)
        toast.error(result.error || t('saveFailed'))
        return
      }
      toast.success(t('updated'))
      router.refresh()
    })
  }

  return (
    <AppCard icon={Tags} title={t('customerLabel')} description={t('customerHint')}>
      <div className="flex flex-wrap items-center gap-3">
        <Select value={value} onValueChange={change} disabled={pending}>
          <SelectTrigger aria-label={t('customerLabel')} className="max-w-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t('customerNone')}</SelectItem>
            {lists.map((list) => (
              <SelectItem key={list.id} value={list.id}>
                {list.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Link
          href="/settings/price-lists"
          className="text-sm text-muted-foreground underline underline-offset-4"
        >
          {t('title')}
        </Link>
      </div>
    </AppCard>
  )
}
