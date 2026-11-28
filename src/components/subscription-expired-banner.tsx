'use client'

import Link from 'next/link'
import { AlertTriangle, ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function SubscriptionExpiredBanner() {
  return (
    <div
      role="alert"
      className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-3 border-b border-destructive/30 bg-destructive/15 px-4 py-2.5 text-sm backdrop-blur-md transition-all sm:px-6"
    >
      <div className="flex items-center gap-2.5 text-destructive-foreground">
        <AlertTriangle
          className="size-4 shrink-0 text-destructive animate-pulse"
          aria-hidden="true"
        />
        <span className="font-semibold text-destructive">14-Day Free Trial Expired:</span>
        <span className="text-foreground">
          Your free trial has ended. New vehicle, customer, and work order creation is locked. Your
          historical records remain safely preserved in read-only mode.
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Button
          asChild
          size="sm"
          variant="destructive"
          className="h-7 text-xs font-medium rounded-full px-3 shadow-sm"
        >
          <Link href="/settings/subscription">
            Subscribe Now <ArrowRight className="ml-1.5 size-3" />
          </Link>
        </Button>
      </div>
    </div>
  )
}
