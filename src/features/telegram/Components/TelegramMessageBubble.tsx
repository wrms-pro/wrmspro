'use client'

import { cn } from '@/lib/utils'
import { formatTime } from '@/lib/format'
import { useDateSettings } from '@/components/date-settings-context'
import { Trash2 } from 'lucide-react'
import type { TelegramMessage } from './TelegramMessagesClient'
import { MessageText } from '@/features/messaging/Components/MessageText'
import { DeliveryStatus } from '@/features/messaging/Components/DeliveryStatus'

export function TelegramMessageBubble({
  msg,
  mounted,
  deleteLabel,
  onDelete,
  onRetry,
  retryingId,
}: {
  msg: TelegramMessage
  mounted: boolean
  deleteLabel: string
  onDelete: (msg: TelegramMessage) => void
  /** Absent where the thread has no way to resend, e.g. a read-only view. */
  onRetry?: (messageId: string) => void
  retryingId?: string | null
}) {
  const { timeFormat } = useDateSettings()
  const isOutbound = msg.direction === 'outbound'
  const time = mounted
    ? formatTime(msg.createdAt, timeFormat)
    : ''

  return (
    <div className={cn('group flex', isOutbound ? 'justify-end' : 'justify-start')}>
      {isOutbound && (
        <button
          type="button"
          onClick={() => onDelete(msg)}
          className="mr-2 self-center text-muted-foreground opacity-0 transition-opacity hover:text-destructive-text group-hover:opacity-100"
          title={deleteLabel}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
      <div
        className={cn(
          'max-w-[75%] rounded-2xl px-4 py-2',
          isOutbound ? 'bg-primary text-primary-foreground' : 'bg-muted'
        )}
      >
        <MessageText body={msg.body} />
        <div
          className={cn(
            'mt-1 flex items-center gap-1.5 text-[10px]',
            isOutbound ? 'justify-end text-primary-foreground/70' : 'text-muted-foreground'
          )}
        >
          <span>{time}</span>
          {isOutbound && (
            <DeliveryStatus
              status={msg.status}
              errorMessage={msg.errorMessage}
              inverted
              onRetry={onRetry && msg.status === 'failed' ? () => onRetry(msg.id) : undefined}
              retrying={retryingId === msg.id}
            />
          )}
        </div>
      </div>
      {!isOutbound && (
        <button
          type="button"
          onClick={() => onDelete(msg)}
          className="ml-2 self-center text-muted-foreground opacity-0 transition-opacity hover:text-destructive-text group-hover:opacity-100"
          title={deleteLabel}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}
