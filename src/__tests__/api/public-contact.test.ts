import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/rate-limit', () => ({
  rateLimit: vi.fn().mockResolvedValue(null),
}))

vi.mock('@/lib/email', () => ({
  getFromAddress: vi.fn().mockResolvedValue('WRMS Pro <noreply@wrmspro.com.au>'),
  sendMail: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/support', () => ({
  getSupportRecipient: vi.fn().mockResolvedValue('support@wrmspro.com.au'),
}))

import { POST } from '@/app/api/public/contact/route'
import { sendMail } from '@/lib/email'
import { rateLimit } from '@/lib/rate-limit'

function makeRequest(body: unknown) {
  return new NextRequest('https://www.wrmspro.com.au/api/public/contact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('POST /api/public/contact', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(rateLimit).mockResolvedValue(null)
    vi.mocked(sendMail).mockResolvedValue(undefined)
  })

  it('rejects missing or invalid contact submissions with 400', async () => {
    const res = await POST(makeRequest({ firstName: '', email: 'not-an-email', message: 'hi' }))
    expect(res.status).toBe(400)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('sends an HTML-escaped enquiry to support recipient on valid submission', async () => {
    const res = await POST(
      makeRequest({
        firstName: 'Alex',
        lastName: 'Smith',
        email: 'alex@workshop.com.au',
        company: 'Harbourside Motors <Pty>',
        message: 'Interested in WRMS Pro for 6 bays.',
      })
    )
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ sent: true })
    expect(sendMail).toHaveBeenCalledTimes(1)
    const arg = vi.mocked(sendMail).mock.calls[0]?.[0]
    expect(arg?.to).toBe('support@wrmspro.com.au')
    expect(arg?.html).toContain('Harbourside Motors &lt;Pty&gt;')
    expect(arg?.html).not.toContain('<Pty>')
  })

  it('enforces rate limiting before sending mail', async () => {
    vi.mocked(rateLimit).mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Too many requests' }), { status: 429 }) as never
    )
    const res = await POST(
      makeRequest({
        firstName: 'Alex',
        email: 'alex@workshop.com.au',
        message: 'Checking rate limits.',
      })
    )
    expect(res.status).toBe(429)
    expect(sendMail).not.toHaveBeenCalled()
  })
})
