'use client'

import Link from 'next/link'
import { useSession } from '@/lib/auth-client'
import { Button } from '@/components/ui/button'
import { ArrowRight, LayoutDashboard } from 'lucide-react'

export function AuthButtons() {
  const { data: session, isPending } = useSession()

  if (isPending) {
    return (
      <div className="flex items-center gap-2 sm:gap-3">
        <div className="h-9 w-16 animate-pulse rounded-md bg-muted hidden sm:block" />
        <div className="h-9 w-28 animate-pulse rounded-md bg-muted hidden sm:block" />
      </div>
    )
  }

  if (session?.user) {
    return (
      <div className="flex items-center gap-2 sm:gap-3">
        <Button
          asChild
          size="sm"
          className="hidden sm:inline-flex bg-brand text-brand-foreground hover:bg-brand/90"
        >
          <Link href="/dashboard">
            Dashboard
            <LayoutDashboard className="ml-1.5 size-4" aria-hidden="true" />
          </Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <Button
        asChild
        variant="outline"
        size="sm"
        className="hidden sm:inline-flex border-brand/40 bg-brand/5 text-foreground hover:bg-brand/10 font-medium"
      >
        <Link href="/api/demo/login">See Live Demo</Link>
      </Button>
      <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
        <Link href="/auth/sign-in">Sign in</Link>
      </Button>
      <Button
        asChild
        size="sm"
        className="hidden sm:inline-flex bg-brand text-brand-foreground hover:bg-brand/90"
      >
        <Link href="/auth/sign-up">
          Get started
          <ArrowRight className="ml-1.5 size-4" aria-hidden="true" />
        </Link>
      </Button>
    </div>
  )
}
