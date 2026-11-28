import Link from 'next/link'
import { source } from '@/features/docs/lib/source'

/**
 * "Related documentation" list. Pass page URLs; titles and descriptions are
 * read from the pages themselves so a renamed page never leaves a stale label.
 */
export function RelatedArticles({
  pages,
  title = 'Related documentation',
}: {
  pages: string[]
  title?: string
}) {
  const items = pages.map((url) => {
    const page = source.getPage(
      url
        .replace(/^\/docs\/?/, '')
        .split('/')
        .filter(Boolean)
    )
    if (!page) throw new Error(`RelatedArticles: no documentation page at ${url}`)
    return page
  })
  return (
    <nav aria-label={title} className="not-prose my-6">
      <p className="mb-2 text-sm font-semibold">{title}</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {items.map((page) => (
          <li key={page.url}>
            <Link
              href={page.url}
              className="block h-full rounded-lg border border-fd-border bg-fd-card p-3 text-sm transition-colors hover:border-wrms-brand"
            >
              <span className="font-medium">{page.data.title}</span>
              {page.data.description ? (
                <span className="mt-1 block text-xs text-fd-muted-foreground">
                  {page.data.description}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
