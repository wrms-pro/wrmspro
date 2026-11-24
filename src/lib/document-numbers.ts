/**
 * Invoice numbers, quote numbers and tire-set references: one place, one rule.
 *
 * Ten paths issued one of these and each derived it separately -- the
 * work-order draft, `createServiceRecord`, converting a quote, converting an
 * inspection, the recurring-invoice action, the recurring-invoice cron, the two
 * importers, and the two quote creators. They had drifted three ways:
 *
 *   * Every one took the trailing digits of the most recently *created* record.
 *     That is not the highest number issued. `invoiceNumber` and `quoteNumber`
 *     are editable, so a workshop correcting one document upward sent the
 *     counter walking back over numbers it had already used.
 *   * `workshop.invoiceStartNumber` was honoured by four paths and ignored by
 *     the quote and inspection conversions, which began at 1001 regardless. A
 *     workshop numbering from 5000 got 1001 from a quote conversion, straight
 *     into numbers it had issued.
 *   * `{month}` was substituted by two paths that hand-rolled the prefix and
 *     left as the literal text `{month}` by everything calling
 *     `resolveInvoicePrefix`.
 *
 * The maximum comes from Postgres, over the trailing digits of every number in
 * the organisation, whatever prefix it carries. Prefixes change each January;
 * the counter does not reset with them, which is the existing behaviour.
 *
 * `substring(string from pattern)` returns the first parenthesised group when
 * the pattern has one and the whole match when it does not; both patterns here
 * anchor at the end and use a group. The 18-digit bound keeps the cast inside
 * `bigint`.
 *
 * These queries are invisible to `check:tenancy`, which reads Prisma model
 * calls, so it is said here: `organizationId` is a bound parameter in the WHERE
 * clause and is never interpolated.
 *
 * Every function here takes an optional client, the way
 * `highestTireSetReference` always did. A caller inside a `withTenant` block
 * must pass its `tx`: without it the counter is read on a different connection,
 * outside the transaction, and cannot see the caller's own uncommitted writes.
 * That is how a retry loop reads the same maximum it just lost a race to.
 *
 * Tire-set references arrived here later with the same defect and a comment
 * that already claimed the fix: it said the reference was "derived from the
 * highest existing number ... which keeps it correct after imports and
 * deletions", and then read the newest row. The backup restore writes each set
 * with its original reference in archive order, which is exactly when those
 * differ.
 *
 * None of this makes issuing a number atomic. Two callers still read the same
 * maximum. What stops a duplicate invoice number is the unique index in
 * `prisma/manual/invoice-number-unique.sql` and the retry in
 * `createDraftRecord`; until that index is applied, duplicates remain possible.
 * Tire sets already carry `@@unique([organizationId, reference])`, so there the
 * loser gets an error rather than a duplicate. Quotes carry nothing at all --
 * `prisma/manual/quote-number-unique.sql` is the missing half. See ADR-011.
 */
import type { Prisma } from '@prisma/client'
import { db } from '@/lib/db'
import { resolveInvoicePrefix } from '@/lib/invoice-utils'

/** Where numbering starts when an organisation has issued none and set none. */
const DEFAULT_START = 1001

function toCount(value: bigint | string | null | undefined): number {
  if (value === null || value === undefined) return 0
  // int8 arrives as a BigInt through Prisma and as a string through some
  // drivers; Number handles both.
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export async function highestInvoiceNumber(
  organizationId: string,
  client: Prisma.TransactionClient | typeof db = db
): Promise<number> {
  // Phase 3 cutover: read from the invoices table, which is now the source of
  // truth for invoice numbers. ServiceRecord still carries invoiceNumber during
  // the dual-write transition period, but the counter must lead the invoices
  // table to avoid re-issuing numbers that already appear there.
  const rows = await client.$queryRaw<{ max: bigint | string | null }[]>`
    SELECT MAX(substring("invoiceNumber" from '([0-9]{1,18})$')::bigint) AS max
    FROM "invoices"
    WHERE "organizationId" = ${organizationId}
      AND "invoiceNumber" ~ '[0-9]$'
  `
  return toCount(rows[0]?.max)
}

export async function highestQuoteNumber(
  organizationId: string,
  client: Prisma.TransactionClient | typeof db = db
): Promise<number> {
  const rows = await client.$queryRaw<{ max: bigint | string | null }[]>`
    SELECT MAX(substring("quoteNumber" from '([0-9]{1,18})$')::bigint) AS max
    FROM "quotes"
    WHERE "organizationId" = ${organizationId}
      AND "quoteNumber" ~ '[0-9]$'
  `
  return toCount(rows[0]?.max)
}

/**
 * The highest tire-set reference issued, for the sequential label staff read
 * out as "set 142".
 *
 * Takes a client because it runs inside the check-in transaction and has to see
 * that transaction's own writes.
 */
export async function highestTireSetReference(
  organizationId: string,
  client: Prisma.TransactionClient | typeof db = db
): Promise<number> {
  const rows = await client.$queryRaw<{ max: bigint | string | null }[]>`
    SELECT MAX(substring("reference" from '([0-9]{1,18})$')::bigint) AS max
    FROM "tire_sets"
    WHERE "organizationId" = ${organizationId}
      AND "reference" ~ '[0-9]$'
  `
  return toCount(rows[0]?.max)
}

/**
 * The number to issue next, respecting a configured starting point.
 *
 * `startNumber` is the workshop's "begin numbering here" setting. It wins while
 * it is ahead of what has been issued and is ignored once the counter passes
 * it, which is what stops it re-issuing old numbers if it is left set.
 */
export function nextNumberAfter(highest: number, startNumber: number): number {
  return Math.max(startNumber || DEFAULT_START, highest + 1)
}

/** Loads the settings a caller has not already read. */
async function numberingSettings(
  organizationId: string,
  client: Prisma.TransactionClient | typeof db = db
): Promise<Record<string, string>> {
  const rows = await client.appSetting.findMany({
    where: {
      organizationId,
      key: {
        in: ['workshop.invoicePrefix', 'workshop.quotePrefix', 'workshop.invoiceStartNumber'],
      },
    },
  })
  const map: Record<string, string> = {}
  for (const row of rows) map[row.key] = row.value
  return map
}

/** The next invoice number, prefix and all. */
export async function issueInvoiceNumber(
  organizationId: string,
  settings?: Record<string, string>,
  client: Prisma.TransactionClient | typeof db = db
): Promise<string> {
  const settingsMap = settings ?? (await numberingSettings(organizationId, client))
  const prefix = resolveInvoicePrefix(settingsMap['workshop.invoicePrefix'] ?? '{year}-')
  const startNumber = Number.parseInt(settingsMap['workshop.invoiceStartNumber'] || '0', 10)
  return `${prefix}${nextNumberAfter(await highestInvoiceNumber(organizationId, client), startNumber)}`
}

/**
 * The next quote number.
 *
 * Quotes have no start-number setting of their own, so they begin at 1001 and
 * continue from the highest issued. Both quote creators started from the newest
 * quote instead, with the same consequence as the invoice paths.
 */
export async function issueQuoteNumber(
  organizationId: string,
  settings?: Record<string, string>,
  client: Prisma.TransactionClient | typeof db = db
): Promise<string> {
  const settingsMap = settings ?? (await numberingSettings(organizationId, client))
  const prefix = resolveInvoicePrefix(settingsMap['workshop.quotePrefix'] ?? 'QT-')
  return `${prefix}${nextNumberAfter(await highestQuoteNumber(organizationId, client), 0)}`
}
