/**
 * The boundary between Prisma's `Decimal` and this codebase's `Money`.
 *
 * ADR-010 puts the conversion at the data-access layer so that arithmetic never
 * touches a `number`. This is that conversion, written and tested before the
 * schema changes, because the obvious one-liner is wrong.
 *
 * **`decimal.toString()` is not safe here.** decimal.js switches to exponential
 * notation outside roughly 1e-7 .. 1e21, and `Money.fromString` rejects it:
 *
 *     new Decimal('1e21').toString()   // "1e+21"  -> throws
 *     new Decimal('1e-7').toString()   // "1e-7"   -> throws
 *     new Decimal('1e21').toFixed(4)   // "1000000000000000000000.0000"  fine
 *     new Decimal('1e-7').toFixed(4)   // "0.0000"                       fine
 *
 * `toFixed(MONEY_SCALE)` always yields plain notation, and scale 4 is exactly
 * what `DECIMAL(19,4)` stores, so for a value that came out of the database it
 * is lossless. It is not lossless for a Decimal built in memory with more than
 * four decimal places -- that rounds, half-up, which is the policy anyway.
 *
 * Nothing here imports Prisma. `DecimalLike` is structural, so `Money` stays
 * dependency-free and these functions are testable against plain decimal.js
 * without a generated client or a database.
 */

import { Money, MONEY_SCALE } from './money'

/**
 * Anything that can render itself at a fixed number of decimal places.
 *
 * Satisfied by `Prisma.Decimal`, `decimal.js`, and `DecimalJsLike`. Structural
 * on purpose: naming the Prisma type here would drag the generated client into
 * every module that reads a price.
 */
export type DecimalLike = {
  toFixed(decimalPlaces: number): string
}

function isDecimalLike(value: unknown): value is DecimalLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as DecimalLike).toFixed === 'function'
  )
}

/**
 * Read a monetary column into `Money`.
 *
 * Accepts what Prisma can hand back for a `Decimal` field, plus the `number`
 * the legacy `Float` columns still return -- so call sites can be converted
 * before the schema is, and keep working either side of the migration.
 *
 * @throws MoneyError if the value is not a finite amount.
 */
export function moneyFromColumn(value: DecimalLike | number | string): Money {
  if (isDecimalLike(value)) return Money.fromString(value.toFixed(MONEY_SCALE))
  if (typeof value === 'number') return Money.fromNumber(value)
  return Money.fromString(value)
}

/** The nullable-column form. `null` and `undefined` pass straight through. */
export function moneyFromNullableColumn(
  value: DecimalLike | number | string | null | undefined
): Money | null {
  if (value === null || value === undefined) return null
  return moneyFromColumn(value)
}

/**
 * Write `Money` back to a monetary column.
 *
 * A string, not a number: Prisma accepts `Decimal | number | string`, and going
 * through `number` would reintroduce the binary rounding this type exists to
 * avoid -- at the very last step, where it would be hardest to notice.
 *
 * Rendered at full scale 4 so the column receives exactly what `Money` holds.
 * Rounding to currency precision is a separate decision, made in
 * `calculateStoredTotalsExact` before the value reaches here.
 */
export function columnFromMoney(amount: Money): string {
  return amount.toString(MONEY_SCALE)
}

/** The nullable-column form. */
export function nullableColumnFromMoney(amount: Money | null | undefined): string | null {
  return amount === null || amount === undefined ? null : columnFromMoney(amount)
}

/**
 * A quantity, rate or markup from a column, as an exact decimal string.
 *
 * `Money.multiply` and `Money.divide` take their factor as `number | string`
 * so that the caller decides how it is read. A Prisma `Decimal` passed through
 * `Number()` would be read as a double, which for a factor is exactly where
 * the error the migration removes would creep back in: it is the multiply, not
 * the rate, that loses the precision.
 */
/**
 * What may be written to a monetary column.
 *
 * Prisma accepts a `Decimal`, a number or a decimal string for a
 * `DECIMAL(19,4)` field, but `DecimalLike` is not one of them: it is
 * structural, and Prisma's own `DecimalJsLike` wants the internal `d`/`e`/`s`
 * fields as well. Rather than widen it, a write takes the string -- which is
 * the form to prefer regardless, see {@link columnFromMoney}. Read a column
 * with `moneyFromColumn` and write it back with `columnFromMoney`.
 */
export type MoneyColumnInput = number | string

export function factorFromColumn(value: DecimalLike | number | string): string {
  return columnFromMoney(moneyFromColumn(value))
}
