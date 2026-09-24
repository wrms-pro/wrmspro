/**
 * Website address normalisation (tester report issue 19): `www.abc.com` was
 * rejected while `https://www.abc.com` was accepted.
 */
import { describe, expect, it } from 'vitest'
import { normalizeWebsiteUrl } from '@/lib/normalize-url'

describe('normalizeWebsiteUrl', () => {
  it.each([
    ['www.abc.com', 'https://www.abc.com'],
    ['abc.com', 'https://abc.com'],
    ['  www.abc.com  ', 'https://www.abc.com'],
    ['https://www.abc.com', 'https://www.abc.com'],
    ['https://www.abc.com/', 'https://www.abc.com'],
    ['http://abc.com.au', 'http://abc.com.au'],
    ['HTTPS://ABC.COM', 'https://abc.com'],
    ['www.abc.com/terms?x=1', 'https://www.abc.com/terms?x=1'],
  ])('accepts %j as %j', (input, expected) => {
    expect(normalizeWebsiteUrl(input)).toBe(expected)
  })

  it('treats empty input as "no website", not as an error', () => {
    expect(normalizeWebsiteUrl('')).toBe('')
    expect(normalizeWebsiteUrl('   ')).toBe('')
  })

  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(document.cookie)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://files.abc.com',
    'file:///etc/passwd',
    'vbscript:msgbox(1)',
    'abccom',
    'www abc.com',
  ])('refuses %j', (input) => {
    expect(normalizeWebsiteUrl(input)).toBeNull()
  })

  it('only ever returns an http(s) URL', () => {
    for (const input of ['www.a.com', 'https://a.com', 'http://a.com/x']) {
      expect(normalizeWebsiteUrl(input)).toMatch(/^https?:\/\//)
    }
  })
})
