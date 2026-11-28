'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  CalendarRange,
  ChevronDown,
  ChevronUp,
  Link2,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react'
import { AppCard } from '@/components/app-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { addHolidayFeed, removeHolidayFeed } from '../Actions/holidayActions'
import { parseIcsCalendar } from '../Lib/ics'

export interface FeedItem {
  url: string
  name?: string
  cachedIcs?: string
}

interface Props {
  initialFeeds: FeedItem[]
  canEdit: boolean
}

export function HolidayFeedsCard({ initialFeeds, canEdit }: Props) {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [expandedFeed, setExpandedFeed] = useState<string | null>(null)

  const handleAdd = async (feedUrl: string, feedName?: string) => {
    if (!feedUrl.trim()) return
    setBusy('add')
    try {
      const res = await addHolidayFeed(feedUrl.trim(), feedName?.trim() || undefined)
      if (!res.success) throw new Error(res.error || 'Failed to subscribe to calendar feed')
      toast.success('Subscribed to calendar feed')
      setUrl('')
      setName('')
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not add calendar feed')
    } finally {
      setBusy(null)
    }
  }

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      const text = await file.text()
      if (!/BEGIN:VCALENDAR/i.test(text.slice(0, 2000))) {
        toast.error('The selected file is not a valid iCalendar (.ics) file')
        return
      }
      setBusy('file')
      // Create a data URI or local feed identifier
      const feedName = file.name.replace(/\.ics$/i, '')
      const fakeUrl = `file://${file.name}`
      const res = await addHolidayFeed(fakeUrl, feedName)
      if (!res.success) throw new Error(res.error || 'Failed to import calendar')
      toast.success(`Imported ${file.name}`)
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not read calendar file')
    } finally {
      setBusy(null)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const handleRefresh = async (feed: FeedItem) => {
    setBusy(feed.url)
    try {
      const res = await addHolidayFeed(feed.url, feed.name)
      if (!res.success) throw new Error(res.error || 'Failed to refresh feed')
      toast.success(`Refreshed ${feed.name || 'calendar feed'}`)
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not refresh calendar feed')
    } finally {
      setBusy(null)
    }
  }

  const handleRemove = async (feedUrl: string) => {
    if (!confirm('Remove this calendar feed and its closures?')) return
    setBusy(feedUrl)
    try {
      const res = await removeHolidayFeed(feedUrl)
      if (!res.success) throw new Error(res.error || 'Failed to remove feed')
      toast.success('Calendar feed removed')
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not remove feed')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div id="holiday-calendars">
      <AppCard
        title="External Calendar Feeds (.ics)"
        description="Subscribe to external holiday or roster calendars via .ics URL or file upload. Events close workshop bookings on matching days."
      >
        <div className="space-y-4">
          {canEdit && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <form
                className="flex flex-1 flex-col gap-2 sm:flex-row"
                onSubmit={(e) => {
                  e.preventDefault()
                  handleAdd(url, name)
                }}
              >
                <Input
                  placeholder="Feed Name (e.g. Victorian Public Holidays)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="sm:w-1/3"
                  disabled={busy !== null}
                />
                <Input
                  placeholder="https://calendar.google.com/.../basic.ics"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  className="flex-1"
                  disabled={busy !== null}
                  type="url"
                />
                <Button type="submit" variant="outline" disabled={!url.trim() || busy !== null}>
                  {busy === 'add' ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Link2 className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Add Feed
                </Button>
              </form>
              <Button
                variant="outline"
                onClick={() => fileRef.current?.click()}
                disabled={busy !== null}
              >
                <Upload className="mr-1.5 h-3.5 w-3.5" />
                Upload .ics
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".ics,text/calendar"
                className="hidden"
                onChange={handleFileSelect}
              />
            </div>
          )}

          {initialFeeds.length === 0 ? (
            <p className="text-sm text-muted-foreground">No external calendar feeds added yet.</p>
          ) : (
            <ul className="space-y-2">
              {initialFeeds.map((feed) => {
                const isExpanded = expandedFeed === feed.url
                const parsedEvents = feed.cachedIcs
                  ? parseIcsCalendar(feed.cachedIcs, feed.name)
                  : []

                return (
                  <li
                    key={feed.url}
                    className="rounded-lg border bg-card p-3 shadow-xs"
                    data-testid="holiday-feed-item"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <CalendarRange className="h-4 w-4 text-muted-foreground" />
                          <span className="font-medium text-sm">
                            {feed.name || 'External Calendar'}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            ({parsedEvents.length} events)
                          </span>
                        </div>
                        <p className="truncate text-xs text-muted-foreground mt-0.5">{feed.url}</p>
                      </div>

                      <div className="flex items-center gap-1">
                        {parsedEvents.length > 0 && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setExpandedFeed(isExpanded ? null : feed.url)}
                            className="h-8 text-xs"
                          >
                            {isExpanded ? (
                              <ChevronUp className="mr-1 h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="mr-1 h-3.5 w-3.5" />
                            )}
                            {isExpanded ? 'Hide' : 'Show'}
                          </Button>
                        )}
                        {canEdit && !feed.url.startsWith('file://') && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            title="Refresh Feed"
                            disabled={busy === feed.url}
                            onClick={() => handleRefresh(feed)}
                          >
                            <RefreshCw
                              className={
                                busy === feed.url ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'
                              }
                            />
                          </Button>
                        )}
                        {canEdit && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive hover:text-destructive"
                            title="Remove Feed"
                            disabled={busy === feed.url}
                            onClick={() => handleRemove(feed.url)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {isExpanded && parsedEvents.length > 0 && (
                      <div className="mt-3 border-t pt-2">
                        <p className="text-xs font-semibold text-muted-foreground mb-1.5">
                          Calendar Events & Closures:
                        </p>
                        <ul className="max-h-40 space-y-1 overflow-y-auto text-xs divide-y divide-border/40">
                          {parsedEvents.map((ev, idx) => (
                            <li
                              key={`${ev.name}-${ev.startDate}-${idx}`}
                              className="flex items-center justify-between py-1"
                            >
                              <span className="font-medium">{ev.name}</span>
                              <span className="text-muted-foreground tabular-nums">
                                {ev.startDate === ev.endDate
                                  ? ev.startDate
                                  : `${ev.startDate} – ${ev.endDate}`}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </AppCard>
    </div>
  )
}
