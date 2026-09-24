import { NextRequest, NextResponse } from 'next/server'
import { getCachedMembership } from '@/lib/cached-session'
import { getAuthContext } from '@/lib/get-auth-context'
import {
  PermissionAction,
  type PermissionInput,
  PermissionSubject,
  resolveAuthorization,
} from '@/lib/permissions'
import { getStorage } from '@/lib/storage'
import type { ByteRange } from '@/lib/storage/types'
import { fileResponseHeaders } from '@/lib/uploads'

/**
 * Every folder the upload routes write into, and the permission needed to read
 * from it. A folder missing here serves 400 for a file that uploaded perfectly
 * well, which reads as a broken image rather than as a misconfiguration.
 *
 * `null` means "any member of the organisation". It is used only for branding,
 * which is deliberately not gated: the customer portal renders a workshop's
 * logo and background to people who are not signed in at all.
 */
const CATEGORY_PERMISSION: Record<string, PermissionInput | null> = {
  vehicles: { action: PermissionAction.READ, subject: PermissionSubject.VEHICLES },
  services: { action: PermissionAction.READ, subject: PermissionSubject.SERVICES },
  quotes: { action: PermissionAction.READ, subject: PermissionSubject.QUOTES },
  inventory: { action: PermissionAction.READ, subject: PermissionSubject.INVENTORY },
  'tire-hotel': { action: PermissionAction.READ, subject: PermissionSubject.TIRE_HOTEL },
  logos: null,
  portal: null,
}

type FileCategory = keyof typeof CATEGORY_PERMISSION

/** Lifetime of a signed storage URL handed to an authorised viewer. */
const SIGNED_URL_TTL_SECONDS = 3600

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const ctx = await getAuthContext()
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const segments = await params
  // Expected: [orgId, category, filename]
  if (segments.path.length !== 3) {
    return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
  }

  const [orgId, category, filename] = segments.path

  // Verify user belongs to the requested org
  if (orgId !== ctx.organizationId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  if (!(category in CATEGORY_PERMISSION)) {
    return NextResponse.json({ error: 'Invalid category' }, { status: 400 })
  }

  // Belonging to the organisation was the only check here. That let any member
  // fetch any file in it: a mechanic with no quotes permission could open a
  // quote attachment, and someone with no customer access could open a
  // customer document, given the URL.
  //
  // Files inherit the permission of the thing they belong to. Branding is the
  // exception -- logos and portal backgrounds are shown to customers who are
  // not logged in at all, so gating them behind a staff permission would break
  // the portal for everyone.
  const required = CATEGORY_PERMISSION[category as FileCategory]
  if (required) {
    const membership = await getCachedMembership(ctx.userId)
    const decision = resolveAuthorization(membership, [required], {
      isSuperAdmin: ctx.isSuperAdmin,
    })
    if (!decision.allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  }

  // Prevent directory traversal
  if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    return NextResponse.json({ error: 'Invalid filename' }, { status: 400 })
  }

  // Streamed, not read into memory. Uploads are allowed up to 500MB and this
  // route serves videos as well as images; `get()` would put every byte of
  // every concurrent download on the heap of an instance that is also serving
  // other tenants.
  const key = { organizationId: orgId, category, filename }

  // Every check above has passed: this person may read this file. With a
  // storage service that can sign URLs, send the browser straight to it
  // instead of streaming the bytes through this function. Behind Amplify that
  // stream was a Lambda in one region reading S3 in another, per image, which
  // is why pages of photos loaded slowly (tester report issue 6); S3 also
  // answers byte ranges for video natively. The signed response carries the
  // same type and inline/attachment decision this route sets below. Off unless
  // STORAGE_SIGNED_REDIRECT=true; local disk returns no URL and falls through.
  if (process.env.STORAGE_SIGNED_REDIRECT === 'true') {
    const labelled = fileResponseHeaders(filename)
    const signed = await getStorage().signedUrl(key, SIGNED_URL_TTL_SECONDS, {
      contentType: labelled['Content-Type'],
      contentDisposition: labelled['Content-Disposition'],
      cacheControl: `private, max-age=${SIGNED_URL_TTL_SECONDS / 2}`,
    })
    if (signed) {
      return new NextResponse(null, {
        status: 302,
        headers: {
          Location: signed,
          // Shorter than the URL's remaining validity (at least half its
          // lifetime), so a cached redirect never points at an expired URL.
          'Cache-Control': 'private, max-age=300',
          'Referrer-Policy': 'no-referrer',
        },
      })
    }
  }
  const parsed = parseRange(request.headers.get('range'))

  // A suffix range ("the last 500 bytes") and a 416 both need the object's
  // length before the read, so those two cases stat first. An ordinary request
  // does not, and does not pay for it.
  let requested: ByteRange | undefined
  if (parsed?.kind === 'unsatisfiable' || parsed?.kind === 'suffix') {
    const info = await getStorage().stat(key)
    if (!info) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    if (parsed.kind === 'unsatisfiable') {
      return rangeNotSatisfiable(info.size)
    }
    // Clamped: a suffix longer than the object is the whole object, which is
    // what RFC 9110 says and what a player expects when it guesses.
    requested = { start: Math.max(0, info.size - parsed.suffix), end: info.size - 1 }
  } else if (parsed?.kind === 'range') {
    requested = { start: parsed.start, end: parsed.end }
  }

  const stored = await getStorage().getStream(key, requested)
  if (!stored) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  // A start past the last byte is only detectable once the length is known,
  // which is inside the driver. Answering 416 rather than an empty 206 is what
  // tells a player it asked for something that is not there.
  if (requested && requested.start > stored.totalSize - 1) {
    await stored.body.cancel()
    return rangeNotSatisfiable(stored.totalSize)
  }

  const headers = new Headers(
    fileResponseHeaders(filename, { cache: 'private, max-age=31536000, immutable' })
  )
  // Advertised on every response, not only on 206: a browser decides whether
  // seeking is possible from the full response to its first request.
  headers.set('accept-ranges', 'bytes')
  headers.set('content-length', String(stored.end - stored.start + 1))

  if (!requested) {
    return new NextResponse(stored.body, { headers })
  }

  headers.set('content-range', `bytes ${stored.start}-${stored.end}/${stored.totalSize}`)
  return new NextResponse(stored.body, { status: 206, headers })
}

function rangeNotSatisfiable(totalSize: number): NextResponse {
  return new NextResponse(null, {
    status: 416,
    headers: { 'accept-ranges': 'bytes', 'content-range': `bytes */${totalSize}` },
  })
}

/**
 * What a `Range` header asked for.
 *
 * Three outcomes rather than two, because they need different answers:
 *
 *   `range`  — absolute, usable as-is.
 *   `suffix` — "the last N bytes", which cannot be turned into an absolute
 *              range without knowing the object's length, so the caller
 *              resolves it.
 *   `unsatisfiable` — syntactically valid and impossible (`bytes=900-100`),
 *              which is a 416. A *malformed* header is different again and
 *              returns undefined: it is not a range request, so it gets the
 *              whole object, which is what RFC 9110 requires.
 *
 * Deliberately narrow: one range only. `bytes=0-`, `bytes=500-999` and
 * `bytes=-500` are what video elements and download managers send. Multipart
 * ranges are a different response format entirely, and declining them by
 * serving the whole object is permitted and universally handled.
 */
type ParsedRange =
  | { kind: 'range'; start: number; end: number }
  | { kind: 'suffix'; suffix: number }
  | { kind: 'unsatisfiable' }

function parseRange(header: string | null): ParsedRange | undefined {
  if (!header) return undefined

  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match) return undefined

  const [, rawStart, rawEnd] = match
  // `bytes=-` names neither end. Not a range, so not a 416.
  if (rawStart === '' && rawEnd === '') return undefined

  if (rawStart === '') {
    const suffix = Number(rawEnd)
    // `bytes=-0` asks for the last zero bytes, which cannot be satisfied.
    if (suffix <= 0) return { kind: 'unsatisfiable' }
    return { kind: 'suffix', suffix }
  }

  const start = Number(rawStart)
  // An open end means "to the last byte". The driver clamps it against the
  // real length, so naming a number past the end is not an error.
  const end = rawEnd === '' ? Number.MAX_SAFE_INTEGER : Number(rawEnd)
  if (end < start) return { kind: 'unsatisfiable' }
  return { kind: 'range', start, end }
}
