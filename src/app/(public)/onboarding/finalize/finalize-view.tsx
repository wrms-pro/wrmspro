'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, CheckCircle2 } from 'lucide-react'
import { finalizeOnboarding } from '@/features/onboarding/Actions/finalizeOnboarding'

export function FinalizeView({ sessionId }: { sessionId: string }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let mounted = true

    async function doFinalize() {
      try {
        const result = await finalizeOnboarding(sessionId)
        if (mounted) {
          if (!result.success) {
            setError(result.error || 'Failed to finalize onboarding')
          } else {
            window.location.href = '/dashboard'
          }
        }
      } catch (err: any) {
        if (mounted) {
          setError(err.message || 'An unexpected error occurred')
        }
      }
    }

    doFinalize()

    return () => {
      mounted = false
    }
  }, [sessionId, router])

  if (error) {
    return (
      <div className="relative z-10 w-full max-w-xl overflow-hidden rounded-3xl bg-background/80 backdrop-blur-xl shadow-2xl border border-white/10 p-8 sm:p-12 text-center">
        <div className="mb-6 inline-flex h-20 w-20 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <svg className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </div>
        <h2 className="mb-2 text-2xl font-bold">Setup Failed</h2>
        <p className="mb-8 text-muted-foreground">{error}</p>
        <button
          type="button"
          onClick={() => router.push('/onboarding')}
          className="rounded-full bg-brand px-8 py-3 font-semibold text-white transition-colors hover:bg-brand/90"
        >
          Try Again
        </button>
      </div>
    )
  }

  return (
    <div className="relative z-10 w-full max-w-xl overflow-hidden rounded-3xl bg-background/80 backdrop-blur-xl shadow-2xl border border-white/10 p-8 sm:p-12 transition-all duration-500 ease-in-out">
      <div className="flex flex-col items-center justify-center py-12 animate-in fade-in zoom-in-95 duration-500 text-center">
        <div className="relative mb-8">
          <div className="absolute inset-0 rounded-full bg-brand/20 animate-ping" />
          <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-brand text-brand-foreground shadow-lg">
            <Loader2 className="h-10 w-10 animate-spin" />
          </div>
        </div>
        <h2 className="text-2xl font-bold mb-2">Finalizing Workspace...</h2>
        <p className="text-muted-foreground animate-pulse">
          Applying your subscription and setting up your environment...
        </p>
        <div className="mt-8 space-y-3 text-sm text-left opacity-70">
          <div className="flex items-center gap-2 text-brand">
            <CheckCircle2 className="h-4 w-4" /> Verifying subscription
          </div>
          <div className="flex items-center gap-2 text-brand">
            <CheckCircle2 className="h-4 w-4" /> Creating secure tenant
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Preparing dashboard
          </div>
        </div>
      </div>
    </div>
  )
}
