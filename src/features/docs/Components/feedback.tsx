import Link from 'next/link'
import { SITE_CONTACT } from '@/lib/site-contact'

/**
 * "Still need help?" box at the foot of every page. The review build had a
 * helpful/not-helpful vote that only ever stayed in the reader's browser; a
 * real way to reach support is more use to someone who is stuck.
 */
export function Feedback({ pageUrl }: { pageUrl: string }) {
  const subject = encodeURIComponent(`Docs question: ${pageUrl}`)
  return (
    <section
      aria-labelledby="feedback-heading"
      className="mt-10 rounded-lg border border-fd-border bg-fd-card p-4"
    >
      <h2 id="feedback-heading" className="text-sm font-semibold">
        Still need help?
      </h2>
      <p className="mt-2 text-sm text-fd-muted-foreground">
        Email{' '}
        <a
          className="font-medium text-wrms-brand-text underline"
          href={`mailto:${SITE_CONTACT.email}?subject=${subject}`}
        >
          {SITE_CONTACT.email}
        </a>
        , call{' '}
        <a className="font-medium text-wrms-brand-text underline" href={SITE_CONTACT.phoneHref}>
          {SITE_CONTACT.phone}
        </a>{' '}
        ({SITE_CONTACT.hours.shortSummary} {SITE_CONTACT.timezoneLabel}), or use the{' '}
        <Link className="font-medium text-wrms-brand-text underline" href="/contact">
          contact form
        </Link>
        . Signed-in users can also send a request from <strong>Settings → Support</strong>.
      </p>
    </section>
  )
}
