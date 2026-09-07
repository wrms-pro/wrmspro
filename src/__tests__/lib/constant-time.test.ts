/**
 * The comparison every signature and shared-secret check in the app routes
 * through.
 *
 * The behaviour worth pinning is not "equal strings are equal" -- it is that
 * the mismatched, empty and wildly-different-length cases return `false`
 * instead of throwing. `crypto.timingSafeEqual` raises on a length mismatch,
 * and a signature check that throws where it should return false becomes a 500
 * at best, and a bypass at worst if some caller up the stack catches it.
 */
import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { secretsMatch } from '@/lib/constant-time'

describe('secretsMatch', () => {
  it('accepts identical secrets', () => {
    expect(secretsMatch('correct-horse-battery-staple', 'correct-horse-battery-staple')).toBe(true)
  })

  it('rejects a secret that differs in one character', () => {
    expect(secretsMatch('sk_live_abc123', 'sk_live_abc124')).toBe(false)
  })

  it('is case sensitive', () => {
    expect(secretsMatch('SecretValue', 'secretvalue')).toBe(false)
  })

  describe('length mismatches return false rather than throwing', () => {
    // This is the whole reason the helper exists. Each of these would raise
    // from a bare timingSafeEqual.
    it.each([
      ['empty provided', 'expected-secret', ''],
      ['empty expected', '', 'provided-secret'],
      ['both empty', '', ''],
      ['provided is a prefix', 'expected-secret', 'expected'],
      ['provided is longer', 'short', 'short-but-then-much-much-longer'],
      ['one byte off', 'abcdef', 'abcde'],
    ])('%s', (_label, expected, provided) => {
      const result = secretsMatch(expected, provided)
      expect(result).toBe(expected === provided)
    })
  })

  it('does not throw on a hugely oversized guess', () => {
    // An attacker controls the length of what they send.
    expect(() => secretsMatch('secret', 'x'.repeat(100_000))).not.toThrow()
    expect(secretsMatch('secret', 'x'.repeat(100_000))).toBe(false)
  })

  it('compares bytes, not normalised text', () => {
    // Composed vs decomposed forms of the same character are different secrets.
    expect(secretsMatch('é', 'é')).toBe(false)
  })

  it('handles non-ascii without truncating', () => {
    expect(secretsMatch('пароль-🔑', 'пароль-🔑')).toBe(true)
    expect(secretsMatch('пароль-🔑', 'пароль-🔒')).toBe(false)
  })

  describe('a missing secret is never a match', () => {
    // Credentials are typed Record<string, string>, so an unconfigured key
    // reads as `string` but is undefined at runtime. Hashing that throws, which
    // would turn "not configured, reject" into a 500.
    it.each([
      ['expected missing', undefined, 'guess'],
      ['provided missing', 'secret', undefined],
      ['expected null', null, 'guess'],
      ['provided null', 'secret', null],
      ['both missing', undefined, undefined],
    ])('%s', (_label, expected, provided) => {
      expect(() => secretsMatch(expected, provided)).not.toThrow()
      expect(secretsMatch(expected, provided)).toBe(false)
    })

    it('does not treat two absent secrets as equal', () => {
      // Two unconfigured webhooks must not authenticate each other.
      expect(secretsMatch(undefined, undefined)).toBe(false)
    })
  })

  it('works on the hex digests it is mostly used for', () => {
    const digest = (body: string) => createHmac('sha256', 'k').update(body).digest('hex')
    expect(secretsMatch(digest('a'), digest('a'))).toBe(true)
    expect(secretsMatch(digest('a'), digest('b'))).toBe(false)
  })
})
