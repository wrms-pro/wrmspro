/**
 * Serving a file without holding it in memory, and letting a player seek.
 *
 * The route read every byte into a `Buffer` and answered 200 to everything.
 * Two consequences, and the second is the one nobody would report as a bug:
 *
 *   - Uploads are allowed up to 500MB and this route serves videos as well as
 *     images. A handful of concurrent downloads put every byte of each on the
 *     heap of an instance that is also serving other tenants.
 *   - `<video>` cannot seek without a 206. Dragging the scrubber on a
 *     ten-minute walkaround re-downloaded the whole file, or did nothing.
 *
 * The permission checks these responses depend on are covered next door in
 * `file-access-permissions.test.ts`; everything here is signed in and allowed,
 * so the subject is the response.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/cached-session', () => ({ getCachedMembership: vi.fn() }))
vi.mock('@/lib/get-auth-context', () => ({ getAuthContext: vi.fn() }))

const getStream = vi.fn()
const stat = vi.fn()
vi.mock('@/lib/storage', () => ({
  getStorage: () => ({ getStream, stat, get: vi.fn() }),
}))

import { getCachedMembership } from '@/lib/cached-session'
import { getAuthContext } from '@/lib/get-auth-context'
import { GET } from '@/app/api/protected/files/[...path]/route'

const ORG = 'org-1'
const TOTAL = 1000

/** The whole object, as bytes, so a slice can be compared against it. */
const OBJECT = new Uint8Array(TOTAL).map((_, i) => i % 256)

function streamOf(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes)
      controller.close()
    },
  })
}

/** What the local driver does: clamp the range, report the object's real size. */
function driverServing(totalSize: number) {
  return async (_key: unknown, range?: { start: number; end: number }) => {
    const start = range ? range.start : 0
    const end = range ? Math.min(range.end, totalSize - 1) : totalSize - 1
    return {
      body: streamOf(OBJECT.slice(start, end + 1)),
      start,
      end,
      totalSize,
    }
  }
}

function get(headers: Record<string, string> = {}) {
  return GET(
    new Request(`https://shop.test/api/protected/files/${ORG}/logos/a1b2c3.mp4`, {
      headers,
    }) as never,
    { params: Promise.resolve({ path: [ORG, 'logos', 'a1b2c3.mp4'] }) }
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getAuthContext).mockResolvedValue({
    userId: 'user-1',
    organizationId: ORG,
    isSuperAdmin: false,
  } as never)
  vi.mocked(getCachedMembership).mockResolvedValue({
    organizationId: ORG,
    roleId: null,
    customRole: null,
  } as never)
  getStream.mockImplementation(driverServing(TOTAL))
  stat.mockResolvedValue({ size: TOTAL, modifiedAt: new Date() })
})

describe('without a Range header', () => {
  it('serves the whole object as a stream, and says ranges are possible', async () => {
    const res = await get()

    expect(res.status).toBe(200)
    // A browser decides whether it may seek from the response to its *first*
    // request, which is not a range request. Omitting this here means seeking
    // never becomes available, however well 206 is implemented.
    expect(res.headers.get('accept-ranges')).toBe('bytes')
    expect(res.headers.get('content-length')).toBe(String(TOTAL))
    expect(res.headers.get('content-range')).toBeNull()

    const body = new Uint8Array(await res.arrayBuffer())
    expect(body.length).toBe(TOTAL)
  })

  it('asks the driver for no range at all', async () => {
    await get()
    expect(getStream.mock.calls[0][1]).toBeUndefined()
  })
})

describe('with a Range header', () => {
  it('answers 206 with the slice and a Content-Range', async () => {
    const res = await get({ range: 'bytes=100-199' })

    expect(res.status).toBe(206)
    expect(res.headers.get('content-range')).toBe(`bytes 100-199/${TOTAL}`)
    expect(res.headers.get('content-length')).toBe('100')

    const body = new Uint8Array(await res.arrayBuffer())
    expect(body).toEqual(OBJECT.slice(100, 200))
  })

  it('treats an open end as "to the last byte"', async () => {
    const res = await get({ range: 'bytes=990-' })

    expect(res.status).toBe(206)
    expect(res.headers.get('content-range')).toBe(`bytes 990-999/${TOTAL}`)
    expect(res.headers.get('content-length')).toBe('10')
  })

  it('resolves a suffix range against the real length', async () => {
    // `bytes=-100` is the last hundred bytes, which cannot be turned into an
    // absolute range without knowing how long the object is.
    const res = await get({ range: 'bytes=-100' })

    expect(res.status).toBe(206)
    expect(res.headers.get('content-range')).toBe(`bytes 900-999/${TOTAL}`)
  })

  it('clamps a suffix longer than the object to the whole object', async () => {
    const res = await get({ range: 'bytes=-5000' })

    expect(res.status).toBe(206)
    expect(res.headers.get('content-range')).toBe(`bytes 0-999/${TOTAL}`)
  })

  it('refuses a backwards range with 416', async () => {
    const res = await get({ range: 'bytes=900-100' })

    expect(res.status).toBe(416)
    expect(res.headers.get('content-range')).toBe(`bytes */${TOTAL}`)
    expect(getStream, 'a 416 should not read the object').not.toHaveBeenCalled()
  })

  it('refuses a start past the end with 416', async () => {
    const res = await get({ range: 'bytes=5000-6000' })

    expect(res.status).toBe(416)
    expect(res.headers.get('content-range')).toBe(`bytes */${TOTAL}`)
  })

  it('serves the whole object when the header is malformed', async () => {
    // Not a range request, so not a 416. RFC 9110: ignore what you cannot
    // parse and answer normally.
    for (const header of ['bytes=abc-def', 'items=0-10', 'bytes=', 'bytes=-']) {
      const res = await get({ range: header })
      expect(res.status, `"${header}" should be ignored, not refused`).toBe(200)
    }
  })

  it('refuses a zero-length suffix', async () => {
    // `bytes=-0` is well-formed and asks for nothing, which cannot be served.
    const res = await get({ range: 'bytes=-0' })
    expect(res.status).toBe(416)
  })
})

describe('when the object is not there', () => {
  it('is 404, not an empty stream', async () => {
    getStream.mockResolvedValue(null)

    const res = await get()

    expect(res.status).toBe(404)
  })

  it('is 404 for a range request too, rather than a 416 about a missing file', async () => {
    stat.mockResolvedValue(null)
    getStream.mockResolvedValue(null)

    const res = await get({ range: 'bytes=-100' })

    expect(res.status).toBe(404)
  })
})
