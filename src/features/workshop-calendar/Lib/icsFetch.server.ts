import 'server-only'
import { checkWebhookUrl } from '@/features/webhooks/Lib/ssrf'
import { MAX_FEED_BYTES } from '../Schema/calendarSchema'

export class FeedFetchError extends Error {}

/**
 * Safely fetches an .ics calendar file over HTTPS, validating URL against SSRF
 * and enforcing a 512KB response body cap.
 */
export async function fetchIcs(url: string): Promise<string> {
  const check = await checkWebhookUrl(url)
  if (!check.ok) {
    throw new FeedFetchError(`Calendar URL cannot be accessed: ${check.reason}`)
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12_000)

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'text/calendar, text/plain;q=0.9, */*;q=0.5',
        'User-Agent': 'WRMS-Pro-Calendar-Sync/1.0',
      },
    })

    if (!res.ok) {
      throw new FeedFetchError(`Calendar server responded with HTTP ${res.status}`)
    }

    const contentLength = res.headers.get('content-length')
    if (contentLength && parseInt(contentLength, 10) > MAX_FEED_BYTES) {
      throw new FeedFetchError('The calendar file exceeds the maximum allowed size (512 KB)')
    }

    const text = await res.text()
    if (text.length > MAX_FEED_BYTES) {
      throw new FeedFetchError('The calendar file exceeds the maximum allowed size (512 KB)')
    }

    if (!/BEGIN:VCALENDAR/i.test(text.slice(0, 2000))) {
      throw new FeedFetchError('The link does not return a valid iCalendar (.ics) file')
    }

    return text
  } catch (err: unknown) {
    if (err instanceof FeedFetchError) throw err
    throw new FeedFetchError(
      controller.signal.aborted
        ? 'The calendar request timed out'
        : 'Could not fetch external calendar feed'
    )
  } finally {
    clearTimeout(timer)
  }
}
