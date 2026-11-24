'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Badge } from '@/components/ui/badge'
import { formatDateHeader, getEventLink } from './calendar-utils'
import { useFormatCurrency } from '@/components/currency-settings-context'
import type { CalendarEvent } from '../Actions/calendarActions'

function getStatusColor(event: CalendarEvent) {
  if (event.type === 'service') {
    switch (event.status) {
      case 'completed':
        return 'bg-success'
      case 'in_progress':
      case 'in-progress':
        return 'bg-info'
      case 'waiting-parts':
        return 'bg-warning'
      default:
        return 'bg-warning'
    }
  }
  if (event.type === 'quote') {
    return event.status === 'sent' ? 'bg-violet-500' : 'bg-violet-300'
  }
  if (event.type === 'message') {
    switch (event.status) {
      case 'sent':
        return 'bg-success'
      case 'failed':
        return 'bg-destructive'
      default:
        return 'bg-info'
    }
  }
  switch (event.status) {
    case 'completed':
      return 'bg-success'
    case 'overdue':
      return 'bg-destructive'
    default:
      return 'bg-slate-400'
  }
}

function getStatusBadge(event: CalendarEvent, t: (key: string) => string) {
  if (event.type === 'service') {
    switch (event.status) {
      case 'completed':
        return (
          <Badge variant="outline" className="text-success border-success text-[10px] px-1.5 py-0">
            {t('events.status.completed')}
          </Badge>
        )
      case 'in_progress':
      case 'in-progress':
        return (
          <Badge variant="outline" className="text-info border-info text-[10px] px-1.5 py-0">
            {t('events.status.inProgress')}
          </Badge>
        )
      case 'waiting-parts':
        return (
          <Badge variant="outline" className="text-warning border-warning text-[10px] px-1.5 py-0">
            {t('events.status.waitingParts')}
          </Badge>
        )
      default:
        return (
          <Badge variant="outline" className="text-warning border-warning text-[10px] px-1.5 py-0">
            {t('events.status.pending')}
          </Badge>
        )
    }
  }
  if (event.type === 'message') {
    switch (event.status) {
      case 'sent':
        return (
          <Badge variant="outline" className="text-success border-success text-[10px] px-1.5 py-0">
            {t('events.status.sent')}
          </Badge>
        )
      case 'failed':
        return (
          <Badge variant="destructive" className="text-[10px] px-1.5 py-0">
            {t('events.status.failed')}
          </Badge>
        )
      default:
        return (
          <Badge variant="outline" className="text-info border-info text-[10px] px-1.5 py-0">
            {t('events.status.queued')}
          </Badge>
        )
    }
  }
  if (event.type === 'quote') {
    switch (event.status) {
      case 'sent':
        return (
          <Badge
            variant="outline"
            className="text-violet-600 border-violet-300 text-[10px] px-1.5 py-0"
          >
            {t('events.status.sent')}
          </Badge>
        )
      case 'approved':
        return (
          <Badge variant="outline" className="text-success border-success text-[10px] px-1.5 py-0">
            {t('events.status.approved')}
          </Badge>
        )
      default:
        return (
          <Badge
            variant="outline"
            className="text-violet-600 border-violet-300 text-[10px] px-1.5 py-0"
          >
            {t('events.status.draft')}
          </Badge>
        )
    }
  }
  switch (event.status) {
    case 'completed':
      return (
        <Badge variant="outline" className="text-success border-success text-[10px] px-1.5 py-0">
          {t('events.status.done')}
        </Badge>
      )
    case 'overdue':
      return (
        <Badge variant="destructive" className="text-[10px] px-1.5 py-0">
          {t('events.status.overdue')}
        </Badge>
      )
    default:
      return (
        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
          {t('events.status.upcoming')}
        </Badge>
      )
  }
}

function getTypeBadge(type: CalendarEvent['type'], t: (key: string) => string) {
  switch (type) {
    case 'service':
      return (
        <Badge
          variant="secondary"
          className="shrink-0 text-[10px] px-1.5 py-0 bg-info/10 text-info dark:text-info"
        >
          {t('events.type.service')}
        </Badge>
      )
    case 'reminder':
      return (
        <Badge
          variant="secondary"
          className="shrink-0 text-[10px] px-1.5 py-0 bg-warning/10 text-warning dark:text-warning"
        >
          {t('events.type.reminder')}
        </Badge>
      )
    case 'quote':
      return (
        <Badge
          variant="secondary"
          className="shrink-0 text-[10px] px-1.5 py-0 bg-violet-500/10 text-violet-700 dark:text-violet-400"
        >
          {t('events.type.quote')}
        </Badge>
      )
    case 'message':
      return (
        <Badge
          variant="secondary"
          className="shrink-0 text-[10px] px-1.5 py-0 bg-info/10 text-info dark:text-info"
        >
          {t('events.type.message')}
        </Badge>
      )
  }
}

interface CalendarEventListProps {
  events: CalendarEvent[]
  dateStr: string // YYYY-MM-DD
  selectedDate: Date
  currencyCode: string
}

export function CalendarEventList({
  events,
  dateStr,
  selectedDate,
  currencyCode,
}: CalendarEventListProps) {
  const formatCurrency = useFormatCurrency()
  const t = useTranslations('calendar')
  const dayEvents = events.filter((e) => e.date === dateStr)

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold">{formatDateHeader(selectedDate)}</p>

      {dayEvents.length === 0 ? (
        <div className="text-center py-8">
          <p className="text-sm text-muted-foreground mb-1">{t('events.noEvents')}</p>
          <p className="text-xs text-muted-foreground">{t('events.selectDay')}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {dayEvents.map((event) => (
            <Link
              key={`${event.type}-${event.id}`}
              href={getEventLink(event)}
              className="flex items-start gap-2.5 rounded-lg border p-2.5 transition-colors hover:bg-muted/50"
            >
              <div className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${getStatusColor(event)}`} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <p className="text-sm font-medium truncate">{event.title}</p>
                  {getStatusBadge(event, t)}
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <p className="text-xs text-muted-foreground truncate">{event.vehicleLabel}</p>
                  {event.time && (
                    <span className="text-xs text-muted-foreground shrink-0">{event.time}</span>
                  )}
                </div>
                {event.customerName && (
                  <p className="text-xs text-muted-foreground">{event.customerName}</p>
                )}
                <div className="flex items-center gap-2 mt-1">
                  {getTypeBadge(event.type, t)}
                  {event.invoiceNumber && (
                    <span className="text-[10px] text-muted-foreground">
                      #{event.invoiceNumber}
                    </span>
                  )}
                  {event.amount != null && (
                    <span className="text-[10px] font-medium ml-auto">
                      {formatCurrency(event.amount, currencyCode)}
                    </span>
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
