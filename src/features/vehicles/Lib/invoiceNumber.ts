/**
 * The next invoice number for an organisation.
 *
 * The previous answer was the trailing digits of the most recently *created*
 * record, plus one. That is not the same as the highest number issued, and the
 * two come apart in ordinary use: `invoiceNumber` is editable, records can be
 * created out of order, and a workshop that sets one invoice to a high number
 * gets the counter walking back over numbers it has already used. Reusing an
 * invoice number is not a cosmetic problem.
 *
 * The prefix varies -- `{year}-` renders differently each January -- but the
 * counter does not reset with it, so the maximum is taken over the trailing
 * digits of every invoice number in the organisation, whatever prefix they
 * carry. `substring(... from '([0-9]{1,18})$')` is the same trailing-digit rule
 * `Number.parseInt` applied, and the 18-digit bound keeps the cast inside
 * `bigint`.
 *
 * This does not make issuing a number atomic. Two drafts created at the same
 * moment still read the same maximum and still produce the same number; what
 * stops that is the unique index in `prisma/manual/invoice-number-unique.sql`,
 * and the retry in `createDraftRecord` that turns a collision into the next
 * number instead of an error. Until that index is applied, duplicate invoice
 * numbers remain possible under concurrency.
 *
 * The tenant filter is a bound parameter. This query is invisible to
 * `check:tenancy`, which reads Prisma model calls only, so it is called out
 * here: `organizationId` is in the WHERE clause and is never interpolated.
 */
import { db } from '@/lib/db'

/** Where numbering starts when an organisation has issued none and set none. */
const DEFAULT_START = 1001

export async function highestInvoiceNumber(organizationId: string): Promise<number> {
  // `substring(string from pattern)` returns the first parenthesised group when
  // the pattern has one, and the whole match when it does not. Here the two are
  // the same, because `$` is zero-width -- the group is for readability. It
  // becomes load-bearing the moment the pattern needs context it should not
  // return, say `'-([0-9]+)$'` to require a separator, and parenthesising more
  // than the digits then changes the answer silently rather than failing.
  const rows = await db.$queryRaw<{ max: bigint | string | null }[]>`
    SELECT MAX(substring("invoiceNumber" from '([0-9]{1,18})$')::bigint) AS max
    FROM "service_records"
    WHERE "organizationId" = ${organizationId}
      AND "invoiceNumber" ~ '[0-9]$'
  `

  const highest = rows[0]?.max
  if (highest === null || highest === undefined) return 0

  // int8 arrives as a BigInt through Prisma and as a string through some
  // drivers; Number handles both.
  const max = Number(highest)
  return Number.isFinite(max) ? max : 0
}

/**
 * The number to issue next, respecting a configured starting point.
 *
 * `startNumber` is the workshop's "begin numbering here" setting. It wins while
 * it is ahead of what has been issued, and is ignored once the counter passes
 * it, which is what stops it re-issuing old numbers if it is left set.
 */
export function nextInvoiceNumber(highest: number, startNumber: number): number {
  return Math.max(startNumber || DEFAULT_START, highest + 1)
}
