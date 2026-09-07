/**
 * The next sequential customer number for an organisation.
 *
 * `customerNumber` is a String column, because a workshop may type its own,
 * and that is why this could not simply be `orderBy: { customerNumber: 'desc' }`
 * with a `take: 1` -- lexicographically "9" sorts above "10". The previous
 * answer was to read *every* numbered customer in the organisation and compute
 * the maximum in JavaScript, on every single customer creation. At a few
 * thousand customers that is a few thousand rows loaded to produce one integer.
 *
 * Postgres can do it in one row. `substring(... from '^[0-9]{1,18}')` takes the
 * leading run of digits, which is what `Number.parseInt` did, so a manually
 * entered "2024-001" still counts as 2024 exactly as before. The 18-digit bound
 * keeps the cast inside `bigint`; a longer run would raise rather than wrap.
 *
 * The tenant filter is a bound parameter. This query is invisible to
 * `check:tenancy`, which only reads Prisma model calls, so it is called out
 * here: `organizationId` is in the WHERE clause and is never interpolated.
 */
import type { Prisma } from '@/generated/prisma/client'
import { db } from '@/lib/db'

/** Numbering starts at 1001, so an organisation with none yet gets 1001. */
const FIRST_CUSTOMER_NUMBER = 1001

type Client = Prisma.TransactionClient | typeof db

export async function nextCustomerNumber(
  organizationId: string,
  client: Client = db
): Promise<string> {
  // `substring(string from pattern)` returns the first parenthesised group when
  // the pattern has one, and the whole match when it does not. No parentheses
  // here, so this is the leading digit run -- what Number.parseInt used to
  // give. Worth knowing when editing: parenthesising part of the pattern
  // changes what comes back without raising anything.
  const rows = await client.$queryRaw<{ max: bigint | string | null }[]>`
    SELECT MAX(substring("customerNumber" from '^[0-9]{1,18}')::bigint) AS max
    FROM "customers"
    WHERE "organizationId" = ${organizationId}
      AND "customerNumber" ~ '^[0-9]'
  `

  const highest = rows[0]?.max
  if (highest === null || highest === undefined) return String(FIRST_CUSTOMER_NUMBER)

  // int8 arrives as a BigInt through Prisma and as a string through some
  // drivers; Number handles both, and a customer number is nowhere near the
  // safe-integer ceiling.
  const max = Number(highest)
  return Number.isFinite(max) ? String(max + 1) : String(FIRST_CUSTOMER_NUMBER)
}
