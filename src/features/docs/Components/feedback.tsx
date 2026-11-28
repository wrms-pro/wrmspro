import Link from 'next/link'
import { COMPANY } from '@/lib/company'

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
          href={`mailto:${COMPANY.email}?subject=${subject}`}
        >
          {COMPANY.email}
        </a>{' '}
        or use the{' '}
        <Link className="font-medium text-wrms-brand-text underline" href="/contact">
          contact form
        </Link>
        . Signed-in users can also send a request from <strong>Settings → Support</strong>.
      </p>
    </section>
  )
}
