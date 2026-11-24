import { describe, expect, it } from 'vitest'
import { redactAnalyticsUrl } from '@/lib/analytics-url'
import { analyticsAllowed } from '@/components/marketing-analytics'

describe('redactAnalyticsUrl', () => {
  it('removes the secret from share links', () => {
    expect(
      redactAnalyticsUrl(
        'https://www.wrmspro.com.au/share/invoice/cmmh0vczm0000oiyan37vuyqf/s3cr3t-token-value'
      )
    ).toBe('https://www.wrmspro.com.au/share/invoice/[org]/[token]')
  })
  it('drops query strings (invitation tokens, redirects)', () => {
    expect(redactAnalyticsUrl('https://x.com/auth/sign-up?invite=abc123')).toBe(
      'https://x.com/auth/sign-up'
    )
  })
  it('replaces record ids in app URLs', () => {
    expect(redactAnalyticsUrl('/customers/cmue8n5qn0002d4ezrehey33g')).toBe('/customers/[id]')
  })
  it('leaves marketing URLs readable', () => {
    expect(redactAnalyticsUrl('https://x.com/blog/what-belongs-on-a-workshop-invoice')).toBe(
      'https://x.com/blog/what-belongs-on-a-workshop-invoice'
    )
  })
})

describe('where Google Analytics may run', () => {
  it.each(['/', '/pricing', '/blog/some-post', '/contact', '/auth/sign-up'])('allows %s', (p) => {
    expect(analyticsAllowed(p)).toBe(true)
  })
  it.each([
    '/dashboard',
    '/customers/abc',
    '/share/invoice/o/t',
    '/auth/sign-in',
    '/portal/x',
    '/settings/account',
  ])('refuses %s', (p) => {
    expect(analyticsAllowed(p)).toBe(false)
  })
})
