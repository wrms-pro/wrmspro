import { randomUUID } from 'node:crypto'
import { getStorage, storageUrl } from '@/lib/storage'

/**
 * Upload validation and hardened serving for user-supplied files.
 *
 * Both halves live here because they are one problem. What a file is allowed
 * to be on the way in decides what it can do on the way out, and the two rules
 * were previously written separately at a dozen call sites -- seven upload
 * routes and five serving routes, each with its own copy of the MIME map.
 *
 * The chain this closes:
 *
 *   1. The logo upload accepted anything whose *client-supplied* `file.type`
 *      started with "image/", so `image/svg+xml` passed.
 *   2. The stored extension came from the user's own filename
 *      (`file.name.split('.').pop()`), with no allowlist, so the file landed
 *      on disk as `<uuid>.svg`.
 *   3. `api/public/logo/[orgId]` serves that file to **anyone, unauthenticated**
 *      as `Content-Type: image/svg+xml`, inline.
 *   4. The application sets no Content-Security-Policy.
 *
 * An SVG is a document, not a picture: it can carry <script>. Navigating
 * directly to that URL therefore ran attacker script on the application's own
 * origin, against any visitor, with no login required.
 *
 * Two defences, because either alone is brittle:
 *
 *   - On upload, the extension comes from an allowlist keyed to the *sniffed*
 *     content, never from the filename or the client's Content-Type. Both are
 *     attacker-controlled.
 *   - On serving, every response carries `nosniff`, a sandboxing CSP, and a
 *     Content-Disposition. SVG keeps rendering inside <img> (browsers never
 *     run scripts there), while direct navigation is sandboxed and inert.
 */

/** Extensions we will ever write to disk, and the type each is served as. */
const SERVED_MIME_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  csv: 'text/csv',
  txt: 'text/plain',
  // Office documents. Attachments only -- see ACTIVE_CONTENT_TYPES.
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  doc: 'application/msword',
  xls: 'application/vnd.ms-excel',
  ppt: 'application/vnd.ms-powerpoint',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
}

/**
 * Types that are documents rather than pictures: they can carry script, or be
 * interpreted as markup. They are still served, but never in a way that lets a
 * browser treat them as a page on our origin.
 */
const ACTIVE_CONTENT_TYPES = new Set([
  'svg',
  'txt',
  'csv',
  'pdf',
  // An Office file is a container that can hold macros and external
  // references. Nothing here should ever be handed to a browser inline.
  'docx',
  'xlsx',
  'pptx',
  'doc',
  'xls',
  'ppt',
])

/**
 * Magic-byte signatures, checked against the actual bytes rather than the
 * declared type. `file.type` and `file.name` both come from the client.
 */
const SIGNATURES: Array<{ ext: string; mime: string; test: (b: Uint8Array) => boolean }> = [
  {
    ext: 'png',
    mime: 'image/png',
    test: (b) => match(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  { ext: 'jpg', mime: 'image/jpeg', test: (b) => match(b, [0xff, 0xd8, 0xff]) },
  { ext: 'gif', mime: 'image/gif', test: (b) => match(b, [0x47, 0x49, 0x46, 0x38]) },
  { ext: 'pdf', mime: 'application/pdf', test: (b) => match(b, [0x25, 0x50, 0x44, 0x46]) },
  // RIFF....WEBP
  {
    ext: 'webp',
    mime: 'image/webp',
    test: (b) => match(b, [0x52, 0x49, 0x46, 0x46]) && match(b, [0x57, 0x45, 0x42, 0x50], 8),
  },
  // ISO base media: ....ftyp, then a brand that tells avif from mp4/mov.
  {
    ext: 'avif',
    mime: 'image/avif',
    test: (b) => match(b, [0x66, 0x74, 0x79, 0x70], 4) && ascii(b, 8, 4) === 'avif',
  },
  {
    ext: 'mp4',
    mime: 'video/mp4',
    test: (b) =>
      // The major brand varies by recorder: phones write mp42/isom/3gp4,
      // Samsung MSNV, Sony XAVC, and downloaded or DASH-muxed files iso5/iso6/
      // dash. The narrower list refused ordinary phone videos as unrecognised.
      match(b, [0x66, 0x74, 0x79, 0x70], 4) &&
      /^(isom|iso[2-9]|mp4|avc1|M4V|mmp4|MSNV|dash|3gp|3g2|XAVC|f4v )/.test(ascii(b, 8, 4)),
  },
  {
    ext: 'mov',
    mime: 'video/quicktime',
    test: (b) => match(b, [0x66, 0x74, 0x79, 0x70], 4) && ascii(b, 8, 4) === 'qt  ',
  },
  // EBML header; matroska and webm share it.
  { ext: 'webm', mime: 'video/webm', test: (b) => match(b, [0x1a, 0x45, 0xdf, 0xa3]) },
  /**
   * Legacy Office (.doc/.xls/.ppt) is an OLE2 compound file. All three share
   * one signature and are told apart only by parsing the directory, which is
   * not worth doing to pick a filename -- they are all served as attachments
   * and none is ever rendered. `resolveOle2` uses the declared type to choose
   * between them and defaults to .doc.
   */
  {
    ext: 'doc',
    mime: 'application/msword',
    test: (b) => match(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
  },
]

/** OOXML and every other zip share `PK`. */
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04]

/**
 * Tell docx from xlsx from pptx -- and either from a plain zip.
 *
 * An OOXML package is a zip whose entries are named by part. The local file
 * headers store those names in plain ASCII near the front of the file, so the
 * package identifies itself in its own bytes: `word/`, `xl/` or `ppt/`. That
 * keeps the module's rule intact -- the extension comes from the contents,
 * never from `file.name` or `file.type`.
 *
 * A zip that is not an Office package returns null and is refused, so this is
 * not a way to smuggle an arbitrary archive in under a document's name.
 */
function resolveOoxml(bytes: Uint8Array): { ext: string; mime: string } | null {
  if (!match(bytes, ZIP_SIGNATURE)) return null
  // The part names sit among the first entries; 64KB is far more than needed
  // and bounds the scan for a large document.
  const limit = Math.min(bytes.length, 64 * 1024)
  if (containsAscii(bytes, 'word/', limit)) return { ext: 'docx', mime: SERVED_MIME_TYPES.docx }
  if (containsAscii(bytes, 'xl/', limit)) return { ext: 'xlsx', mime: SERVED_MIME_TYPES.xlsx }
  if (containsAscii(bytes, 'ppt/', limit)) return { ext: 'pptx', mime: SERVED_MIME_TYPES.pptx }
  return null
}

/**
 * Does `needle` appear as ASCII within the first `limit` bytes?
 *
 * Byte-wise on purpose. Decoding the window to a string first would mean
 * `String.fromCharCode(...)` over tens of thousands of arguments, which
 * overflows the call stack -- the existing `ascii` helper is only ever handed
 * a few bytes and is safe for that, but not for a window this size.
 */
function containsAscii(bytes: Uint8Array, needle: string, limit: number): boolean {
  const target = new Uint8Array(needle.length)
  for (let i = 0; i < needle.length; i++) target[i] = needle.charCodeAt(i)
  const end = Math.min(bytes.length, limit) - target.length
  outer: for (let i = 0; i <= end; i++) {
    for (let j = 0; j < target.length; j++) {
      if (bytes[i + j] !== target[j]) continue outer
    }
    return true
  }
  return false
}

/** Which legacy Office format an OLE2 container claims to be. */
function resolveOle2(declaredType: string): { ext: string; mime: string } {
  const type = declaredType.split(';')[0].trim().toLowerCase()
  if (type.includes('excel') || type.includes('ms-excel')) {
    return { ext: 'xls', mime: SERVED_MIME_TYPES.xls }
  }
  if (type.includes('powerpoint')) {
    return { ext: 'ppt', mime: SERVED_MIME_TYPES.ppt }
  }
  return { ext: 'doc', mime: SERVED_MIME_TYPES.doc }
}

function match(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false
  return signature.every((byte, i) => bytes[offset + i] === byte)
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  if (bytes.length < offset + length) return ''
  return String.fromCharCode(...bytes.subarray(offset, offset + length))
}

/**
 * Identify a file from its leading bytes.
 *
 * Returns null for anything unrecognised, including text-shaped formats. SVG,
 * CSV and plain text have no signature -- they are just text -- so they are
 * resolved by {@link validateUpload} against the declared type instead, and
 * only where a route opts into accepting them.
 */
export function sniffFileType(bytes: Uint8Array): { ext: string; mime: string } | null {
  for (const candidate of SIGNATURES) {
    if (candidate.test(bytes)) return { ext: candidate.ext, mime: candidate.mime }
  }
  return null
}

export type UploadPolicy = {
  /** Extensions this route accepts. Anything else is rejected outright. */
  allow: string[]
  maxBytes: number
}

export type UploadCheck =
  | { ok: true; extension: string; mime: string }
  | { ok: false; error: string; status: 400 | 413 }

/**
 * Reject an oversized upload from its declared size alone, before its bytes are
 * read.
 *
 * Worth a separate function because of *when* it has to be called. Routes
 * previously reached the size check through `validateUpload`, which needs the
 * bytes -- so the limit was enforced only after the whole file was already
 * resident. Measured on a 50MB upload: `formData()` costs ~100MB of external
 * memory and `arrayBuffer()` costs ~100MB again. Checking first drops the
 * second half for a file that was going to be refused anyway, which at
 * `service-files`' 500MB limit is around a gigabyte not allocated.
 *
 * It does **not** make uploads bounded. `request.formData()` has already
 * buffered the body by the time a route holds a `File`, so the first copy is
 * spent before any application code runs. Bounding that needs streaming
 * multipart parsing, which is an architectural change, not a guard -- recorded
 * as debt rather than pretended away.
 *
 * Returns null when the size is acceptable, so callers read as
 * `if (tooBig) return ...`.
 */
export function checkUploadSize(
  file: { size: number },
  maxBytes: number
): (UploadCheck & { ok: false }) | null {
  if (file.size <= maxBytes) return null
  const mb = Math.round(maxBytes / (1024 * 1024))
  return { ok: false, error: `File must be under ${mb}MB`, status: 413 }
}

/**
 * Decide whether an upload may be stored, and under what extension.
 *
 * The returned extension is derived from the file's contents where the format
 * has a signature, and is never taken from the submitted filename. That is the
 * property that matters: a file called `logo.png` that actually contains
 * `<svg><script>` must not be stored as `.png` *or* as `.svg` unless the route
 * accepts SVG, and must never be served as something a browser will execute.
 */
export function validateUpload(
  file: { name: string; type: string; size: number },
  bytes: Uint8Array,
  policy: UploadPolicy
): UploadCheck {
  const oversized = checkUploadSize(file, policy.maxBytes)
  if (oversized) return oversized

  // OOXML first: it is a zip, and a zip has no signature of its own in the
  // table above, so an unqualified sniff would fall through to "unrecognised"
  // and refuse every .docx and .xlsx.
  const ooxml = resolveOoxml(bytes)
  if (ooxml) {
    if (!policy.allow.includes(ooxml.ext)) {
      return {
        ok: false,
        error: `${ooxml.ext.toUpperCase()} files are not allowed here`,
        status: 400,
      }
    }
    return { ok: true, extension: ooxml.ext, mime: ooxml.mime }
  }

  const sniffed = sniffFileType(bytes)
  if (sniffed) {
    // All three legacy Office formats share one OLE2 signature, so the sniff
    // reports 'doc' and the declared type picks between them. Safe because
    // every one of them is served as an attachment either way.
    const resolved = sniffed.ext === 'doc' ? resolveOle2(file.type) : sniffed
    if (!policy.allow.includes(resolved.ext)) {
      return {
        ok: false,
        error: `${resolved.ext.toUpperCase()} files are not allowed here`,
        status: 400,
      }
    }
    return { ok: true, extension: resolved.ext, mime: resolved.mime }
  }

  // No signature: only the text-shaped formats are legitimate, and only where
  // the route opted in. Everything else is unidentifiable and refused rather
  // than trusted.
  const declared = declaredTextExtension(file.type)
  if (declared && policy.allow.includes(declared)) {
    return { ok: true, extension: declared, mime: SERVED_MIME_TYPES[declared] }
  }

  return { ok: false, error: 'Unrecognised or unsupported file type', status: 400 }
}

function declaredTextExtension(contentType: string): string | null {
  const type = contentType.split(';')[0].trim().toLowerCase()
  if (type === 'image/svg+xml') return 'svg'
  if (type === 'text/csv') return 'csv'
  if (type === 'text/plain') return 'txt'
  return null
}

/** Extension of a stored filename, lowercased, with no leading dot. */
export function storedExtension(filename: string): string {
  const parts = filename.split('.')
  return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : ''
}

/**
 * Response headers for serving a stored upload.
 *
 * `inline` asks the browser to render rather than download, which is what an
 * <img> needs. It is honoured only for formats that cannot carry script;
 * anything active is forced to `attachment` so following the URL downloads the
 * file instead of rendering it as a document on our origin.
 *
 * The CSP is the second line: `default-src 'none'` with `sandbox` leaves an
 * SVG inert even if it is somehow rendered as a document, and costs nothing
 * for an ordinary image.
 */
export function fileResponseHeaders(
  filename: string,
  options: { cache?: string; inline?: boolean } = {}
): Record<string, string> {
  const ext = storedExtension(filename)
  const contentType = SERVED_MIME_TYPES[ext] ?? 'application/octet-stream'
  const active = ACTIVE_CONTENT_TYPES.has(ext)
  const inline = options.inline !== false && !active

  return {
    'Content-Type': contentType,
    // Without this a browser may sniff past our declared type and decide a
    // file is HTML after all.
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${sanitizeFilename(filename)}"`,
    'Cache-Control': options.cache ?? 'private, max-age=31536000, immutable',
  }
}

/**
 * Strip anything from a filename that could break out of the quoted
 * Content-Disposition value or inject a second header.
 */
export function sanitizeFilename(filename: string): string {
  return filename.replace(/[^\w.\-]/g, '_').slice(0, 128) || 'file'
}

export type ReceivedUpload =
  | { ok: true; url: string; file: File; extension: string; mime: string }
  | { ok: false; error: string; status: number }

/**
 * Take a file off a multipart request, check it, and store it.
 *
 * The three simple upload routes -- vehicle images, inventory images, quote
 * files -- ran character-identical copies of this, differing only in the
 * category, the allowed extensions and the size limit. Two of them were byte
 * for byte the same but for a single word. That is the extension allowlist and
 * the magic-byte check, which is what closed the stored-XSS chain: tighten it
 * in one route and the others keep accepting what it used to.
 *
 * The size check runs before the bytes are read. `arrayBuffer()` costs a second
 * full copy of the body, and a file already over the limit should not be paid
 * for twice.
 *
 * Authentication stays in the route, where the 401 is visible.
 */
export async function receiveUpload(
  request: Request,
  options: UploadPolicy & { organizationId: string; category: string }
): Promise<ReceivedUpload> {
  const { requireActiveSubscription } = await import('@/lib/features')
  await requireActiveSubscription(options.organizationId, 'upload files')

  const formData = await request.formData()
  const file = formData.get('file') as File | null
  if (!file) return { ok: false, error: 'No file provided', status: 400 }

  const oversized = checkUploadSize(file, options.maxBytes)
  if (oversized) return { ok: false, error: oversized.error, status: oversized.status }

  const bytes = new Uint8Array(await file.arrayBuffer())
  const check = validateUpload(file, bytes, { allow: options.allow, maxBytes: options.maxBytes })
  if (!check.ok) return { ok: false, error: check.error, status: check.status }

  const key = {
    organizationId: options.organizationId,
    category: options.category,
    // Generated, never taken from the uploaded filename.
    filename: `${randomUUID()}.${check.extension}`,
  }
  await getStorage().put(key, bytes, check.mime)

  return { ok: true, url: storageUrl(key), file, extension: check.extension, mime: check.mime }
}
