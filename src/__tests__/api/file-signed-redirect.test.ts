/**
 * Sending an authorised viewer to a signed storage URL instead of streaming.
 *
 * Behind Amplify every image was a Lambda in one region reading S3 in another
 * (tester report issue 6). With STORAGE_SIGNED_REDIRECT=true the route answers
 * 302 to a short-lived signed URL. The redirect is the file itself, so the
 * only thing that makes it safe is that it is issued *after* every check --
 * which is what most of this file asserts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/cached-session', () => ({ getCachedMembership: vi.fn() }))
vi.mock('@/lib/get-auth-context', () => ({ getAuthContext: vi.fn() }))

const signedUrl = vi.fn()
const getStream = vi.fn()
const stat = vi.fn()
vi.mock('@/lib/storage', () => ({
  getStorage: () => ({ signedUrl, getStream, stat, get: vi.fn() }),
}))

import { getCachedMembership } from '@/lib/cached-session'
import { getAuthContext } from '@/lib/get-auth-context'
import { GET } from '@/app/api/protected/files/[...path]/route'

const ORG = 'org-1'
const SIGNED = 'https://bucket.s3.us-east-1.amazonaws.com/org-1/quotes/a.png?X-Amz-Signature=abc'

function get(category: string, filename: string, org = ORG) {
  return GET(
    new Request(`https://shop.test/api/protected/files/${org}/${category}/${filename}`) as never,
    { params: Promise.resolve({ path: [org, category, filename] }) }
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  process.env.STORAGE_SIGNED_REDIRECT = 'true'
  vi.mocked(getAuthContext).mockResolvedValue({
    userId: 'user-1',
    organizationId: ORG,
    isSuperAdmin: false,
  } as never)
  // An owner: the default caller is someone allowed to read the file. A
  // member with no role is no longer that (UNASSIGNED_MEMBER_ACCESS = 'none').
  vi.mocked(getCachedMembership).mockResolvedValue({
    organizationId: ORG,
    role: 'owner',
    roleId: null,
    customRole: null,
  } as never)
  signedUrl.mockResolvedValue(SIGNED)
  getStream.mockResolvedValue({
    body: new ReadableStream({
      start(c) {
        c.enqueue(new Uint8Array([1, 2, 3]))
        c.close()
      },
    }),
    start: 0,
    end: 2,
    totalSize: 3,
  })
  stat.mockResolvedValue({ size: 3, modifiedAt: new Date() })
})

afterEach(() => {
  delete process.env.STORAGE_SIGNED_REDIRECT
})

describe('when enabled and the viewer is allowed', () => {
  it('redirects to the signed URL without streaming the bytes', async () => {
    const res = await get('quotes', 'a.png')

    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(SIGNED)
    // Must expire well before the URL does.
    expect(res.headers.get('cache-control')).toBe('private, max-age=300')
    // The signed query string is a credential; do not hand it on as a referrer.
    expect(res.headers.get('referrer-policy')).toBe('no-referrer')
    expect(getStream).not.toHaveBeenCalled()
  })

  it('asks storage to label the response the way the route would have', async () => {
    await get('quotes', 'a.png')

    expect(signedUrl).toHaveBeenCalledTimes(1)
    const [key, ttl, response] = signedUrl.mock.calls[0]
    expect(key).toEqual({ organizationId: ORG, category: 'quotes', filename: 'a.png' })
    expect(ttl).toBe(3600)
    expect(response.contentType).toBe('image/png')
    expect(response.contentDisposition).toMatch(/^inline/)
  })

  it('keeps an SVG, which can carry script, as an attachment', async () => {
    await get('quotes', 'drawing.svg')

    const [, , response] = signedUrl.mock.calls[0]
    expect(response.contentDisposition).toMatch(/^attachment/)
  })
})

describe('falls back to streaming', () => {
  it('when the flag is off', async () => {
    delete process.env.STORAGE_SIGNED_REDIRECT
    const res = await get('quotes', 'a.png')

    expect(res.status).toBe(200)
    expect(signedUrl).not.toHaveBeenCalled()
  })

  it('when the driver cannot sign (local disk)', async () => {
    signedUrl.mockResolvedValue(null)
    const res = await get('quotes', 'a.png')

    expect(res.status).toBe(200)
    expect(getStream).toHaveBeenCalled()
  })
})

describe('never signs before the checks pass', () => {
  it('signed out', async () => {
    vi.mocked(getAuthContext).mockResolvedValue(null)
    expect((await get('quotes', 'a.png')).status).toBe(401)
    expect(signedUrl).not.toHaveBeenCalled()
  })

  it("another organisation's file", async () => {
    expect((await get('quotes', 'a.png', 'org-2')).status).toBe(403)
    expect(signedUrl).not.toHaveBeenCalled()
  })

  it('a member without permission for the category', async () => {
    vi.mocked(getCachedMembership).mockResolvedValue({
      organizationId: ORG,
      role: 'member',
      roleId: 'role-1',
      customRole: { isAdmin: false, permissions: [] },
    } as never)
    expect((await get('quotes', 'a.png')).status).toBe(403)
    expect(signedUrl).not.toHaveBeenCalled()
  })

  it('a traversal attempt', async () => {
    expect((await get('quotes', '..secret.png')).status).toBe(400)
    expect(signedUrl).not.toHaveBeenCalled()
  })
})
