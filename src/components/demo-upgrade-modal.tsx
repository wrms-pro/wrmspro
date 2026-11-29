'use client'

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Sparkles, ArrowRight, CheckCircle2, ShieldAlert } from 'lucide-react'
import { useRouter } from 'next/navigation'

export function DemoUpgradeModal({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()

  const handleStartTrial = () => {
    onOpenChange(false)
    router.push('/auth/sign-up')
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-md p-6">
        <AlertDialogHeader className="space-y-3 text-left">
          <div className="flex items-center gap-2">
            <div className="flex size-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <ShieldAlert className="size-5" />
            </div>
            <div className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2.5 py-0.5 text-xs font-semibold text-brand">
              <Sparkles className="size-3" />
              Live Demo Notice
            </div>
          </div>
          <AlertDialogTitle className="text-xl font-bold tracking-tight text-foreground">
            The Live Demo is Read-Only
          </AlertDialogTitle>
          <AlertDialogDescription className="text-sm text-muted-foreground leading-relaxed">
            You are currently exploring WRMS Pro in read-only demo mode. Creating, modifying, and
            deleting workshop records is disabled so the demo remains clean and reliable for all
            visitors.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="my-4 rounded-xl border border-border/60 bg-muted/30 p-4 space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Start your own workshop account
          </p>
          <ul className="space-y-2 text-xs text-foreground/90">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
              <span>Full 14-day free trial — no credit card required</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
              <span>Full access to work orders, quoting, parts & invoicing</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
              <span>Fast 2-minute setup with your workshop branding</span>
            </li>
          </ul>
        </div>

        <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <AlertDialogCancel className="w-full sm:w-auto">Continue Exploring</AlertDialogCancel>
          <Button
            onClick={handleStartTrial}
            className="w-full sm:w-auto gap-2 bg-brand text-brand-foreground font-semibold hover:bg-brand/90"
          >
            Start 14-Day Free Trial
            <ArrowRight className="size-4" />
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
