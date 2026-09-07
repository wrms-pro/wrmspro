'use client'

import { AlertCircle, Loader2, RotateCw } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'

/**
 * What happened to an outbound message.
 *
 * The three channels reported this three different ways: WhatsApp showed the
 * status and the reason, SMS showed the bare word "failed", and Telegram
 * showed nothing at all — so a Telegram message that never left looked
 * identical in the thread to one the customer had read.
 *
 * The reason in particular was recorded and never displayed. `errorMessage`
 * has been on all three tables the whole time, holding the carrier's or the
 * provider's own words — "invalid number", "chat not found", "insufficient
 * balance" — every one of which tells the workshop what to do next. Showing
 * "failed" and withholding that is the difference between a fix and a shrug.
 */
/** What the send paths actually write. See `lib/notifications/channels.ts`. */
const KNOWN_STATUSES = ['queued', 'sent', 'failed', 'received', 'delivered', 'read'] as const

export function DeliveryStatus({
  status,
  errorMessage,
  onRetry,
  retrying,
  inverted,
  className,
}: {
  status: string
  errorMessage?: string | null
  /** Absent when the caller has nothing to retry with. */
  onRetry?: () => void
  retrying?: boolean
  /** True inside a filled bubble, where muted-foreground disappears. */
  inverted?: boolean
  className?: string
}) {
  const t = useTranslations('messages.delivery')
  const failed = status === 'failed'

  // Only the statuses this app writes are translated. A value from somewhere
  // else is shown verbatim rather than sent to `t`, which throws on a missing
  // key — an untranslated word in a thread is a blemish, a thrown error is a
  // blank conversation.
  const label = (KNOWN_STATUSES as readonly string[]).includes(status)
    ? t(`status.${status}` as 'status.sent')
    : status

  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      <span className={cn('capitalize', failed && 'font-medium')}>{label}</span>

      {failed && (
        <>
          <AlertCircle className="h-3 w-3 shrink-0" aria-hidden />
          {errorMessage && (
            // Title rather than always-visible: the reason is often a long
            // provider string, and it would push every other message off the
            // screen in a thread with a run of failures.
            <span className="max-w-[18rem] truncate" title={errorMessage}>
              {errorMessage}
            </span>
          )}
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={retrying}
              className={cn(
                'inline-flex items-center gap-1 underline underline-offset-2',
                inverted ? 'hover:text-primary-foreground' : 'hover:text-foreground',
                retrying && 'opacity-60'
              )}
            >
              {retrying ? (
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
              ) : (
                <RotateCw className="h-3 w-3" aria-hidden />
              )}
              {t('retry')}
            </button>
          )}
        </>
      )}
    </span>
  )
}
