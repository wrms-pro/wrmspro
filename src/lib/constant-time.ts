/**
 * Comparing secrets without leaking them through timing.
 *
 * `===` on strings short-circuits at the first differing byte, so the time it
 * takes to reject a wrong secret depends on how much of it was right. Against
 * an endpoint an attacker can call repeatedly -- a webhook URL, a signed media
 * link -- that recovers the secret one byte at a time.
 *
 * Six places in this codebase needed the same primitive and each grew its own
 * copy. That is a bad thing to hand-roll six times, because the correct version
 * has two non-obvious requirements:
 *
 *   1. `crypto.timingSafeEqual` **throws** when the two buffers differ in
 *      length. Called directly on attacker-supplied input, a signature check
 *      that should return `false` raises instead, and what that becomes -- a
 *      500, a crash, or a caught exception treated as success -- depends
 *      entirely on the caller.
 *   2. Guarding that with a length check first is correct but leaks the length.
 *      Harmless for a fixed-width digest; not harmless for a shared secret.
 *
 * Hashing both sides first answers both: SHA-256 digests are always 32 bytes,
 * so the comparison can never throw, and the length of the input is not
 * observable in the result.
 */

import { createHash, timingSafeEqual } from 'node:crypto'

/**
 * Whether two secrets are equal, in time that does not depend on how much of
 * `provided` was correct.
 *
 * Safe for values of any length, including empty and mismatched ones. Compares
 * bytes, not meaning: it is for secrets, signatures and tokens, not for
 * user-facing text where case or Unicode normalisation might matter.
 *
 * A missing value on either side is never a match. This matters more than it
 * looks: credentials arrive as `Record<string, string>`, so an unconfigured key
 * is typed `string` but is `undefined` at runtime, and callers reasonably read
 * the type and skip the guard. Hashing `undefined` throws a TypeError, which
 * would turn "this webhook is not configured, reject it" into a 500 -- the
 * exact failure this helper exists to prevent. Refusing instead keeps the safe
 * direction: a secret nobody configured cannot be matched by anything.
 */
export function secretsMatch(
  expected: string | null | undefined,
  provided: string | null | undefined
): boolean {
  if (typeof expected !== 'string' || typeof provided !== 'string') return false
  return timingSafeEqual(sha256(expected), sha256(provided))
}

function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest()
}
