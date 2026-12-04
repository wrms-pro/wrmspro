'use client'

import { useEffect, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/page-header'

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    console.error('Dashboard Error:', error)
  }, [error])

  const handleRetry = () => {
    startTransition(() => {
      router.refresh()
      reset()
    })
  }

  return (
    <>
      <PageHeader />
      <div className="flex h-[70vh] flex-col items-center justify-center p-4 text-center">
        <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-destructive/10 text-destructive-text">
          <AlertTriangle className="h-10 w-10" />
        </div>
        <h1 className="mb-2 text-2xl font-bold tracking-tight">Failed to load dashboard</h1>
        <p className="mb-4 max-w-md text-muted-foreground">
          We couldn&apos;t load your workshop overview right now. Try re-running the dashboard
          queries below, or continue directly to Work Orders.
        </p>
        {error.digest && (
          <p className="mb-6 font-mono text-xs text-muted-foreground">Reference: {error.digest}</p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button onClick={handleRetry} disabled={isPending} className="gap-2">
            <RotateCcw className="h-4 w-4" />
            Try again
          </Button>
          <Button variant="outline" asChild>
            <Link href="/work-orders">Go to Work Orders</Link>
          </Button>
        </div>
      </div>
    </>
  )
}
