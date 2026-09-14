import type { AbstractIntlMessages } from 'next-intl'

/**
 * The subset of the message catalogue a route group's client components need.
 *
 * The root layout used to hand every namespace to `NextIntlClientProvider`,
 * which serialised the whole catalogue -- 38 namespaces, ~285 KB of the
 * landing page's 380 KB of HTML -- into every page, including marketing pages
 * whose client code reads one namespace. Each route group now provides what
 * its own client components use; server components are unaffected, since
 * `getTranslations` reads the request config directly.
 *
 * Namespace granularity is the safe cut. Within a namespace the app builds
 * keys dynamically (`t(\`status.${x}\`)`), uses `t.raw`/`t.rich`, and reads
 * `useMessages().pdf` in the invoice layout preview, so nothing finer than a
 * namespace can be dropped without a silent hole in the UI.
 *
 * An inner provider replaces the outer one for its subtree rather than
 * merging with it, so every list here must carry `common`: it is what the
 * root shell (toasts, the connection banner, the error page) and every
 * shared component read.
 */
export function pickMessages(
  messages: AbstractIntlMessages,
  namespaces: readonly string[]
): AbstractIntlMessages {
  const picked: AbstractIntlMessages = {}
  for (const ns of namespaces) {
    if (ns in messages) picked[ns] = messages[ns]
  }
  return picked
}

/** What the root layout ships. Everything else is scoped to a route group. */
export const ROOT_CLIENT_NAMESPACES = ['common'] as const
