'use client'

import { useEffect } from 'react'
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
  useEffect(() => {
    console.error('Dashboard Error:', error)
  }, [error])

  return (
    <>
      <PageHeader />
      <div className="flex h-[70vh] flex-col items-center justify-center p-4 text-center">
        <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-destructive/10 text-destructive-text">
          <AlertTriangle className="h-10 w-10" />
        </div>
        <h1 className="mb-2 text-2xl font-bold tracking-tight">Failed to load dashboard</h1>
        <p className="mb-8 max-w-md text-muted-foreground">
          We encountered an error while attempting to load your dashboard data. This might be a
          temporary network issue.
        </p>
        <Button onClick={() => reset()} className="gap-2">
          <RotateCcw className="h-4 w-4" />
          Try again
        </Button>
      </div>
    </>
  )
}
