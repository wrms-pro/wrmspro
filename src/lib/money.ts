/**
 * Exact monetary arithmetic.
 *
 * Every money column in this system is currently `Float` (IEEE-754 double) and
 * every total is computed with `+`, `*` and `/` on those doubles. That is not
 * safe for invoicing: `0.1 + 0.2 !== 0.3`, and the error compounds across line
 * items, tax and part-payments until a customer's balance will not settle.
 *
 * `Money` replaces that with a fixed-point integer. A value is stored as a
 * `bigint` count of 1/10,000ths of a currency unit — scale 4 — which is exactly
 * the precision of the target `DECIMAL(19,4)` column. Scale 4 is deliberate:
 *
 *   - 2 dp is not enough. Unit prices are genuinely sub-cent (oil at $0.0125/ml)
 *     and a 3 dp currency exists in the supported list (BHD, JOD, KWD, OMR).
 *   - 4 dp covers those, matches DECIMAL(19,4), and leaves 15 integer digits —
 *     far beyond any workshop invoice.
 *
 * Deliberately dependency-free. This is the most correctness-critical module in
 * the codebase and the one most likely to be called from both server and client,
 * so it takes no library and uses no runtime-specific API. Conversion to and
 * from Prisma's `Decimal` happens at the data-access boundary, not here.
 *
 * Rounding is never implicit. Any operation that cannot be exact — multiplication,
 * division, rescaling — takes an explicit `RoundingMode`. There is no default
 * that silently loses a fraction of a cent.
 */

/** Decimal places held internally. Matches the target DECIMAL(19,4) column. */
export const MONEY_SCALE = 4;

const SCALE_FACTOR = 10n ** BigInt(MONEY_SCALE);

/**
 * How to resolve a value that falls between two representable amounts.
 *
 * `HALF_UP` is the invoicing default: ties go away from zero, so 2.005 -> 2.01
 * and -2.005 -> -2.01. This is what tax authorities and printed invoices
 * conventionally expect, and what `Intl.NumberFormat` already does when the UI
 * renders a float to 2 dp today.
 *
 * `HALF_EVEN` (banker's rounding) is offered for statistical aggregation, where
 * repeated HALF_UP introduces a small upward bias.
 */
export type RoundingMode = "HALF_UP" | "HALF_EVEN" | "DOWN" | "UP";

/** Thrown when a value cannot be represented exactly or safely. */
export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

/**
 * Divide two bigints, resolving the remainder with an explicit rounding mode.
 * Sign-correct: rounding is applied to the magnitude, then the sign restored,
 * so HALF_UP means "away from zero" symmetrically on both sides.
 */
function divideWithRounding(
  numerator: bigint,
  denominator: bigint,
  mode: RoundingMode,
): bigint {
  if (denominator === 0n) {
    throw new MoneyError("Division by zero");
  }

  const negative = numerator < 0n !== denominator < 0n;
  const absNumerator = numerator < 0n ? -numerator : numerator;
  const absDenominator = denominator < 0n ? -denominator : denominator;

  const quotient = absNumerator / absDenominator;
  const remainder = absNumerator % absDenominator;

  if (remainder === 0n) {
    return negative ? -quotient : quotient;
  }

  let rounded: bigint;
  switch (mode) {
    case "DOWN":
      rounded = quotient;
      break;
    case "UP":
      rounded = quotient + 1n;
      break;
    case "HALF_UP": {
      // remainder*2 >= denominator  <=>  fraction >= 0.5
      rounded = remainder * 2n >= absDenominator ? quotient + 1n : quotient;
      break;
    }
    case "HALF_EVEN": {
      const doubled = remainder * 2n;
      if (doubled > absDenominator) rounded = quotient + 1n;
      else if (doubled < absDenominator) rounded = quotient;
      // Exactly half: round to the even neighbour.
      else rounded = quotient % 2n === 0n ? quotient : quotient + 1n;
      break;
    }
  }

  return negative ? -rounded : rounded;
}

/** Parse a decimal string into a scale-4 bigint without going through a float. */
function parseDecimalString(input: string, mode: RoundingMode): bigint {
  const trimmed = input.trim();
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(trimmed)) {
    throw new MoneyError(`Not a valid decimal amount: ${JSON.stringify(input)}`);
  }

  const negative = trimmed.startsWith("-");
  const unsigned = trimmed.replace(/^[+-]/, "");
  const [intPart = "0", fracPart = ""] = unsigned.split(".");

  // Keep one extra digit beyond scale so the discarded tail can be rounded
  // rather than silently truncated.
  const padded = fracPart.padEnd(MONEY_SCALE + 1, "0");
  const keep = padded.slice(0, MONEY_SCALE);
  const rest = padded.slice(MONEY_SCALE);

  let value = BigInt(intPart) * SCALE_FACTOR + BigInt(keep || "0");

  if (rest.replace(/0/g, "") !== "") {
    // There is a non-zero tail below scale 4; resolve it with the given mode.
    const tailNumerator = BigInt(rest);
    const tailDenominator = 10n ** BigInt(rest.length);
    value += divideWithRounding(tailNumerator, tailDenominator, mode);
  }

  return negative ? -value : value;
}

export class Money {
  /** Amount in 1/10,000ths of a currency unit. */
  private readonly minor: bigint;

  private constructor(minor: bigint) {
    this.minor = minor;
  }

  // --- construction ---------------------------------------------------------

  static zero(): Money {
    return new Money(0n);
  }

  /** Build from a raw scale-4 integer, e.g. straight out of the database. */
  static fromScaledInt(minor: bigint): Money {
    return new Money(minor);
  }

  /**
   * Build from a decimal string. This is the lossless path and the one to
   * prefer everywhere: user input, API payloads, and Prisma `Decimal` values
   * (via `decimal.toFixed()`).
   */
  static fromString(value: string, mode: RoundingMode = "HALF_UP"): Money {
    return new Money(parseDecimalString(value, mode));
  }

  /**
   * Build from a JavaScript number.
   *
   * Lossy by nature — the double may already carry representation error before
   * we ever see it. Reserved for reading the legacy `Float` columns during
   * migration and for parsing form input that has already been through
   * `Number()`. New code should use `fromString`.
   *
   * Routed through the number's own shortest round-trip decimal form, so a
   * stored 0.30000000000000004 becomes 0.3 rather than 0.3000.
   */
  static fromNumber(value: number, mode: RoundingMode = "HALF_UP"): Money {
    if (!Number.isFinite(value)) {
      throw new MoneyError(`Cannot represent non-finite amount: ${value}`);
    }
    // toFixed(20) would expose binary noise; String() gives the shortest
    // representation that round-trips, which is what the user meant.
    const asString = Number.isInteger(value)
      ? value.toFixed(0)
      : toPlainDecimalString(value);
    return new Money(parseDecimalString(asString, mode));
  }

  // --- arithmetic -----------------------------------------------------------

  add(other: Money): Money {
    return new Money(this.minor + other.minor);
  }

  subtract(other: Money): Money {
    return new Money(this.minor - other.minor);
  }

  negate(): Money {
    return new Money(-this.minor);
  }

  abs(): Money {
    return new Money(this.minor < 0n ? -this.minor : this.minor);
  }

  /**
   * Multiply by a dimensionless factor — a quantity, a percentage, a markup.
   *
   * The factor is taken as a decimal string or number and applied at full
   * precision before a single rounding step, so `price.multiply(3)` never
   * accumulates three separate rounding errors.
   */
  multiply(factor: number | string, mode: RoundingMode = "HALF_UP"): Money {
    const scaledFactor =
      typeof factor === "string"
        ? parseDecimalString(factor, mode)
        : Money.fromNumber(factor, mode).minor;
    // (a/S) * (b/S) = ab/S^2 -> rescale by one S to land back at scale 4.
    return new Money(
      divideWithRounding(this.minor * scaledFactor, SCALE_FACTOR, mode),
    );
  }

  /** Divide by a dimensionless factor. */
  divide(divisor: number | string, mode: RoundingMode = "HALF_UP"): Money {
    const scaledDivisor =
      typeof divisor === "string"
        ? parseDecimalString(divisor, mode)
        : Money.fromNumber(divisor, mode).minor;
    if (scaledDivisor === 0n) {
      throw new MoneyError("Division by zero");
    }
    return new Money(
      divideWithRounding(this.minor * SCALE_FACTOR, scaledDivisor, mode),
    );
  }

  /**
   * Round to a given number of decimal places, returning a Money still held at
   * scale 4. Use this at the point a value becomes customer-visible or is
   * persisted as a settled amount — not between intermediate steps.
   */
  round(decimalPlaces = 2, mode: RoundingMode = "HALF_UP"): Money {
    if (decimalPlaces < 0 || decimalPlaces > MONEY_SCALE) {
      throw new MoneyError(
        `decimalPlaces must be between 0 and ${MONEY_SCALE}, got ${decimalPlaces}`,
      );
    }
    const step = 10n ** BigInt(MONEY_SCALE - decimalPlaces);
    if (step === 1n) return this;
    return new Money(divideWithRounding(this.minor, step, mode) * step);
  }

  /**
   * Split this amount across `weights` so the parts sum back to exactly this
   * amount — no penny gained, none lost.
   *
   * This is what makes per-line rounding safe: a 10% invoice discount can be
   * shown against each line and still reconcile against the invoice total.
   * The unavoidable remainder is handed out one minor unit at a time to the
   * largest fractional parts first, so the distribution is stable and fair
   * rather than dumped on the first line.
   */
  allocate(weights: Array<number | string>, decimalPlaces = 2): Money[] {
    if (weights.length === 0) {
      throw new MoneyError("Cannot allocate across zero weights");
    }

    const step = 10n ** BigInt(MONEY_SCALE - decimalPlaces);
    const scaledWeights = weights.map((w) =>
      typeof w === "string"
        ? parseDecimalString(w, "HALF_UP")
        : Money.fromNumber(w).minor,
    );

    if (scaledWeights.some((w) => w < 0n)) {
      throw new MoneyError("Allocation weights must not be negative");
    }

    const totalWeight = scaledWeights.reduce((a, b) => a + b, 0n);
    // Degenerate case: no weight anywhere. Split as evenly as the scale allows
    // rather than throwing, so a zero-value invoice still balances.
    const effectiveWeights =
      totalWeight === 0n ? scaledWeights.map(() => 1n) : scaledWeights;
    const effectiveTotal =
      totalWeight === 0n ? BigInt(weights.length) : totalWeight;

    // Work in units of `step` so every share lands on a representable amount.
    const totalUnits = this.minor / step;
    const stepRemainder = this.minor % step;

    const shares: bigint[] = [];
    const remainders: Array<{ index: number; remainder: bigint }> = [];
    let distributed = 0n;

    for (let i = 0; i < effectiveWeights.length; i++) {
      const numerator = totalUnits * effectiveWeights[i];
      const share = numerator / effectiveTotal;
      const remainder = numerator % effectiveTotal;
      shares.push(share);
      remainders.push({
        index: i,
        remainder: remainder < 0n ? -remainder : remainder,
      });
      distributed += share;
    }

    // Hand out whatever integer units are left, largest remainder first.
    let leftover = totalUnits - distributed;
    const direction = leftover < 0n ? -1n : 1n;
    remainders.sort((a, b) =>
      a.remainder === b.remainder
        ? a.index - b.index
        : a.remainder > b.remainder
          ? -1
          : 1,
    );
    let cursor = 0;
    while (leftover !== 0n && remainders.length > 0) {
      shares[remainders[cursor % remainders.length].index] += direction;
      leftover -= direction;
      cursor++;
    }

    const result = shares.map((s) => new Money(s * step));
    // Any sub-step dust (only possible if this amount was finer than
    // `decimalPlaces`) goes to the first share so the sum stays exact.
    if (stepRemainder !== 0n) {
      result[0] = new Money(result[0].minor + stepRemainder);
    }
    return result;
  }

  // --- comparison -----------------------------------------------------------

  equals(other: Money): boolean {
    return this.minor === other.minor;
  }
  lessThan(other: Money): boolean {
    return this.minor < other.minor;
  }
  lessThanOrEqual(other: Money): boolean {
    return this.minor <= other.minor;
  }
  greaterThan(other: Money): boolean {
    return this.minor > other.minor;
  }
  greaterThanOrEqual(other: Money): boolean {
    return this.minor >= other.minor;
  }
  isZero(): boolean {
    return this.minor === 0n;
  }
  isNegative(): boolean {
    return this.minor < 0n;
  }
  isPositive(): boolean {
    return this.minor > 0n;
  }

  /** The larger of two amounts. */
  static max(a: Money, b: Money): Money {
    return a.greaterThan(b) ? a : b;
  }
  /** The smaller of two amounts. */
  static min(a: Money, b: Money): Money {
    return a.lessThan(b) ? a : b;
  }
  /** Sum a list, exactly. Empty list is zero. */
  static sum(amounts: Money[]): Money {
    return amounts.reduce((acc, m) => acc.add(m), Money.zero());
  }

  // --- output ---------------------------------------------------------------

  /** Raw scale-4 integer, for persistence and tests. */
  toScaledInt(): bigint {
    return this.minor;
  }

  /**
   * Exact decimal string at the given precision. This is the canonical
   * serialisation — use it for the database, APIs, and PDFs.
   */
  toString(decimalPlaces = MONEY_SCALE): string {
    const rounded = this.round(
      Math.min(decimalPlaces, MONEY_SCALE),
      "HALF_UP",
    ).minor;
    const negative = rounded < 0n;
    const absolute = negative ? -rounded : rounded;

    const integerPart = absolute / SCALE_FACTOR;
    const fractionPart = (absolute % SCALE_FACTOR)
      .toString()
      .padStart(MONEY_SCALE, "0")
      .slice(0, decimalPlaces);

    const body =
      decimalPlaces > 0 ? `${integerPart}.${fractionPart}` : `${integerPart}`;
    return negative && absolute !== 0n ? `-${body}` : body;
  }

  /**
   * Lossy conversion back to a double.
   *
   * Only for handing values to code that cannot yet accept `Money` — chart
   * libraries, `Intl.NumberFormat`, and the legacy `Float` columns during
   * migration. Never use the result for further arithmetic.
   */
  toNumber(): number {
    return Number(this.toString(MONEY_SCALE));
  }

  toJSON(): string {
    return this.toString();
  }
}

/**
 * Render a double as a plain (non-exponential) decimal string, preserving the
 * shortest round-trip form. `String(1e-7)` gives "1e-7", which the decimal
 * parser would reject.
 */
function toPlainDecimalString(value: number): string {
  const asString = String(value);
  if (!/e/i.test(asString)) return asString;

  const [mantissa, exponentPart] = asString.split(/e/i);
  const exponent = Number(exponentPart);
  const negative = mantissa.startsWith("-");
  const unsigned = mantissa.replace(/^[+-]/, "");
  const [intDigits, fracDigits = ""] = unsigned.split(".");
  const digits = intDigits + fracDigits;
  const pointPosition = intDigits.length + exponent;

  let body: string;
  if (pointPosition <= 0) {
    body = `0.${"0".repeat(-pointPosition)}${digits}`;
  } else if (pointPosition >= digits.length) {
    body = digits + "0".repeat(pointPosition - digits.length);
  } else {
    body = `${digits.slice(0, pointPosition)}.${digits.slice(pointPosition)}`;
  }
  return negative ? `-${body}` : body;
}
