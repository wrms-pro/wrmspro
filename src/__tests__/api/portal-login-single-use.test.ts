/**
 * A portal login credential works once.
 *
 * Both flows read the row, checked that it was unused, and then wrote
 * `usedAt` in a separate statement. Two requests carrying the same token or
 * code both passed the check before either reached the write, so a
 * single-use credential was usable as many times as it was replayed
 * concurrently. Forwarded mail and the link scanners that sit in front of
 * corporate mailboxes make that a race that actually happens.
 *
 * The fix puts `usedAt: null` in the WHERE clause of the update, so Postgres
 * decides the winner. These tests pin the two halves of that: the condition is
 * really in the statement, and losing the race denies the login rather than
 * carrying on to mint a session.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({
  db: {
    organization: { findFirst: vi.fn(), findUnique: vi.fn() },
    // findFirst, not findUnique: the lookup is scoped by organisation now, and
    // a token-plus-org filter is not a unique key.
    customerMagicLink: { findFirst: vi.fn(), updateMany: vi.fn() },
    customerSmsCode: { findFirst: vi.fn(), updateMany: vi.fn() },
    customer: { findFirst: vi.fn() },
    customerSession: { create: vi.fn() },
    appSetting: { findMany: vi.fn(), findUnique: vi.fn() },
    // The portal login runs inside a tenant transaction: the URL names the
    // workshop, so the token is checked inside it.
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}))
vi.mock('@/lib/portal-slug', () => ({
  resolvePortalOrg: vi.fn(async () => ({ id: 'org-1', slug: 'org-1' })),
}))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => null) }))
vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({ set: vi.fn(), get: vi.fn(), delete: vi.fn() })),
}))

import { db } from '@/lib/db'

const ORG = 'org-1'
const FUTURE = new Date(Date.now() + 60_000)

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
  vi.mocked(db.organization.findFirst).mockResolvedValue({ id: ORG } as never)
  vi.mocked(db.organization.findUnique).mockResolvedValue({ id: ORG } as never)
  vi.mocked(db.customer.findFirst).mockResolvedValue({ id: 'cust-1', email: 'a@b.test' } as never)
  vi.mocked(db.customerSession.create).mockResolvedValue({ token: 'sess' } as never)
  vi.mocked(db.appSetting.findMany).mockResolvedValue([] as never)
})

describe('magic link', () => {
  beforeEach(() => {
    vi.mocked(db.customerMagicLink.findFirst).mockResolvedValue({
      id: 'link-1',
      organizationId: ORG,
      email: 'a@b.test',
      usedAt: null,
      expiresAt: FUTURE,
    } as never)
  })

  it('consumes the link with usedAt in the where clause, not by id alone', async () => {
    vi.mocked(db.customerMagicLink.updateMany).mockResolvedValue({ count: 1 } as never)
    const { GET } = await import('@/app/(public)/portal/[orgId]/auth/verify/route')

    await GET(
      new Request('https://x.test/portal/org-1/auth/verify?token=t') as never,
      {
        params: Promise.resolve({ orgId: ORG }),
      } as never
    )

    expect(
      vi.mocked(db.customerMagicLink.updateMany),
      'an update by id alone lets two concurrent requests both win'
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'link-1', usedAt: null }),
      })
    )
  })

  it('issues no session when another request consumed the link first', async () => {
    vi.mocked(db.customerMagicLink.updateMany).mockResolvedValue({ count: 0 } as never)
    const { GET } = await import('@/app/(public)/portal/[orgId]/auth/verify/route')

    await GET(
      new Request('https://x.test/portal/org-1/auth/verify?token=t') as never,
      {
        params: Promise.resolve({ orgId: ORG }),
      } as never
    )

    expect(
      vi.mocked(db.customerSession.create),
      'losing the race must deny the login, not continue past it'
    ).not.toHaveBeenCalled()
  })
})

describe('sms code', () => {
  beforeEach(() => {
    vi.mocked(db.customerSmsCode.findFirst).mockResolvedValue({
      id: 'code-1',
      organizationId: ORG,
      phone: '+4712345678',
      usedAt: null,
      expiresAt: FUTURE,
    } as never)
  })

  const request = () =>
    new Request('https://x.test/api/public/portal/org-1/auth/sms-verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone: '+4712345678', code: '123456' }),
    })

  it('consumes the code with usedAt in the where clause', async () => {
    vi.mocked(db.customerSmsCode.updateMany).mockResolvedValue({ count: 1 } as never)
    const { POST } = await import('@/app/api/public/portal/[orgId]/auth/sms-verify/route')

    await POST(request() as never, { params: Promise.resolve({ orgId: ORG }) } as never)

    expect(vi.mocked(db.customerSmsCode.updateMany)).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'code-1', usedAt: null }),
      })
    )
  })

  it('issues no session when another request consumed the code first', async () => {
    vi.mocked(db.customerSmsCode.updateMany).mockResolvedValue({ count: 0 } as never)
    const { POST } = await import('@/app/api/public/portal/[orgId]/auth/sms-verify/route')

    const response = await POST(
      request() as never,
      {
        params: Promise.resolve({ orgId: ORG }),
      } as never
    )

    expect(response.status).toBe(400)
    expect(vi.mocked(db.customerSession.create)).not.toHaveBeenCalled()
  })
})
