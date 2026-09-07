/**
 * The server/client boundary for money.
 *
 * A Prisma `Decimal` is a class instance. React cannot send one to a client
 * component -- it refuses anything that is not a plain object -- so every
 * record that reaches a `'use client'` component has to be converted first.
 * This is not a type-checking nicety: passing one through fails at runtime with
 * "Only plain objects can be passed to Client Components".
 *
 * Numbers, not strings. The client formats these for display and puts them in
 * form fields, both of which want a number, and every client component already
 * types them that way. The exactness the migration buys is on the server and in
 * the column: totals are computed with `Money` and stored as `DECIMAL(19,4)`.
 * What crosses to the browser is a rendering of that figure, and the server
 * recomputes authoritative totals on save rather than trusting what comes back.
 *
 * Use it at the boundary and nowhere else. Reaching for this inside server code
 * to make a type error go away puts the arithmetic back on doubles, which is
 * the thing the migration exists to prevent -- read the column with
 * `moneyFromColumn` there instead.
 */

/** Structural, so this module needs neither Prisma nor decimal.js. */
type DecimalObject = { toFixed(decimalPlaces: number): string; toNumber(): number }

/**
 * `Decimal` becomes `number`; `Date`, `Buffer` and friends are left alone.
 *
 * The `toNumber` check is what distinguishes a Decimal from an ordinary object.
 * Recursion stops at anything without an index signature, so the depth stays
 * bounded by the shape of the record rather than by the type system.
 */
export type Serialised<T> = T extends DecimalObject
  ? number
  : T extends Date
    ? Date
    : // A method is a property whose type is a function, and mapping over it
      // strips the call signature. Without this branch the type quietly says a
      // class instance loses its methods while the runtime hands it back
      // untouched -- the two disagreeing is worse than either alone.
      T extends (...args: never[]) => unknown
      ? T
      : T extends Array<infer Element>
        ? Array<Serialised<Element>>
        : T extends object
          ? { [Key in keyof T]: Serialised<T[Key]> }
          : T

function isDecimal(value: unknown): value is DecimalObject {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as DecimalObject).toNumber === 'function' &&
    typeof (value as DecimalObject).toFixed === 'function'
  )
}

/**
 * Replace every `Decimal` in a fetched record with the number it represents.
 *
 * Walks arrays and plain objects. `Date` is passed through untouched -- React
 * serialises those itself, and turning one into a number would be a silent
 * change of meaning rather than a formatting choice.
 */
export function serialiseDecimals<T>(value: T): Serialised<T> {
  if (isDecimal(value)) return value.toNumber() as Serialised<T>
  if (value instanceof Date) return value as Serialised<T>
  if (Array.isArray(value)) return value.map(serialiseDecimals) as Serialised<T>
  if (value !== null && typeof value === 'object') {
    // Only plain objects are walked. A class instance that is not a Decimal is
    // left as it is, so this cannot quietly flatten something with behaviour.
    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) return value as Serialised<T>

    const out: Record<string, unknown> = {}
    for (const [key, nested] of Object.entries(value)) {
      out[key] = serialiseDecimals(nested)
    }
    return out as Serialised<T>
  }
  return value as Serialised<T>
}
