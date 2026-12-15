'use client'

import { useEffect, useTransition } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { AlertTriangle, RotateCcw, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { type ErrorClass, formatErrorMessageForClass } from '@/lib/error-taxonomy'

interface ReadErrorFallbackProps {
  message?: string
  errorClass?: ErrorClass
  reference?: string
  retryLabel?: string
}

/**
 * Drop-in read error fallback preserving the existing centered layout while
 * replacing misleading "saving" copy with honest read-specific guidance, an
 * inline loading skeleton during retry, and clean auth redirect when expired.
 */
export function ReadErrorFallback({
  message,
  errorClass = 'READ_FAILED',
  reference,
  retryLabel = 'Try again',
}: ReadErrorFallbackProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    if (errorClass === 'AUTH_EXPIRED' && typeof window !== 'undefined') {
      const qs = searchParams.toString()
      const current = `${pathname || '/'}${qs ? `?${qs}` : ''}`
      window.location.href = `/login?returnTo=${encodeURIComponent(current)}`
    }
  }, [errorClass, pathname, searchParams])

  const safeMessage = (() => {
    if (message && !/\bsaving\b/i.test(message)) return message
    return formatErrorMessageForClass(errorClass, { operation: 'read', reference })
  })()

  const handleRetry = () => {
    startTransition(() => {
      router.refresh()
    })
  }

  return (
    <div
      className="flex h-[50vh] flex-col items-center justify-center gap-3 px-4 text-center"
      role="alert"
      data-error-class={errorClass}
    >
      {isPending ? (
        <div className="w-full max-w-sm space-y-3" aria-label="Retrying load">
          <Skeleton className="mx-auto h-8 w-8 rounded-full" />
          <Skeleton className="mx-auto h-4 w-56" />
          <Skeleton className="mx-auto h-8 w-28" />
        </div>
      ) : (
        <>
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
            {errorClass === 'OFFLINE' ? (
              <WifiOff className="h-5 w-5" />
            ) : (
              <AlertTriangle className="h-5 w-5" />
            )}
          </div>
          <p className="max-w-md text-sm text-muted-foreground">{safeMessage}</p>
          {reference && !safeMessage.includes(reference) && (
            <p className="font-mono text-xs text-muted-foreground">Reference: {reference}</p>
          )}
          {errorClass !== 'NOT_FOUND' && errorClass !== 'AUTH_EXPIRED' && (
            <Button variant="outline" size="sm" onClick={handleRetry} className="gap-1.5">
              <RotateCcw className="h-3.5 w-3.5" />
              {retryLabel}
            </Button>
          )}
        </>
      )}
    </div>
  )
}
