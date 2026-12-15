'use client'

import { useEffect, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * A page failing inside the app keeps the app around it.
 *
 * There was no error boundary under (authenticated), so any server component
 * that threw -- one bad query on one card -- unmounted the sidebar and the
 * navigation and replaced the whole viewport with the site-wide 500 page,
 * whose only way out was a hard reload of "/". This one renders in place of
 * the page content only; the shell, and every other route, stays usable.
 */
// biome-ignore lint/suspicious/noShadowRestrictedNames: Next.js error boundary convention
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const t = useTranslations('common')
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    console.error(error)
  }, [error])

  const handleRetry = () => {
    startTransition(() => {
      router.refresh()
      reset()
    })
  }

  if (isPending) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md space-y-3 rounded-2xl border bg-card p-8 shadow-sm">
          <Skeleton className="mx-auto h-14 w-14 rounded-full" />
          <Skeleton className="mx-auto h-5 w-48" />
          <Skeleton className="mx-auto h-4 w-64" />
          <Skeleton className="mx-auto h-9 w-32" />
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border bg-card p-8 text-center shadow-sm">
        <div className="mb-5 inline-flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10">
          <Wrench className="h-7 w-7 text-destructive-text" strokeWidth={1.5} />
        </div>
        <h1 className="text-lg font-semibold tracking-tight">{t('errorPage.title')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t('errorPage.description')}</p>
        {error.digest && (
          <p className="mt-3 font-mono text-xs text-muted-foreground">Reference: {error.digest}</p>
        )}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button onClick={handleRetry}>{t('errorPage.tryAgain')}</Button>
          <Button variant="outline" asChild>
            <Link href="/dashboard">{t('errorPage.backToDashboard')}</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}
