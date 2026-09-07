/**
 * The stored-XSS chain these rules exist to break:
 *
 *   1. the logo upload accepted any client-declared "image/*", so image/svg+xml passed
 *   2. the stored extension came from the user's filename, so it landed as .svg
 *   3. api/public/logo/[orgId] serves that file to anyone, unauthenticated, as
 *      image/svg+xml, inline
 *   4. the app sets no CSP
 *
 * An SVG can carry <script>, so navigating to that URL ran attacker script on
 * the application's own origin with no login required.
 */
import { describe, expect, it } from 'vitest'
import {
  fileResponseHeaders,
  sanitizeFilename,
  sniffFileType,
  storedExtension,
  validateUpload,
} from '@/lib/uploads'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])
const GIF = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0])
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
])
const SVG_TEXT = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
)

const IMAGES = { allow: ['png', 'jpg', 'webp', 'avif'], maxBytes: 5 * 1024 * 1024 }

function upload(name: string, type: string, size = 100) {
  return { name, type, size }
}

describe('sniffFileType', () => {
  it('identifies formats from their leading bytes', () => {
    expect(sniffFileType(PNG)?.ext).toBe('png')
    expect(sniffFileType(JPEG)?.ext).toBe('jpg')
    expect(sniffFileType(GIF)?.ext).toBe('gif')
    expect(sniffFileType(PDF)?.ext).toBe('pdf')
    expect(sniffFileType(WEBP)?.ext).toBe('webp')
  })

  it('does not claim to recognise text-shaped formats', () => {
    // SVG, CSV and plain text have no signature. Guessing would be worse than
    // saying so: they are resolved against the declared type, and only where a
    // route opts in.
    expect(sniffFileType(SVG_TEXT)).toBeNull()
  })

  it('handles bytes shorter than a signature without throwing', () => {
    expect(sniffFileType(new Uint8Array([0x89]))).toBeNull()
    expect(sniffFileType(new Uint8Array())).toBeNull()
  })
})

describe('validateUpload', () => {
  it('rejects an SVG that claims to be a PNG', () => {
    // The whole chain in one case: attacker-controlled filename AND
    // attacker-controlled Content-Type, both saying png, real content svg.
    const result = validateUpload(upload('logo.png', 'image/png'), SVG_TEXT, IMAGES)
    expect(result.ok).toBe(false)
  })

  it('rejects an SVG uploaded honestly where the route does not allow it', () => {
    const result = validateUpload(upload('logo.svg', 'image/svg+xml'), SVG_TEXT, IMAGES)
    expect(result.ok).toBe(false)
  })

  it('takes the extension from the content, never from the filename', () => {
    const result = validateUpload(upload('totally-a-pdf.pdf', 'application/pdf'), PNG, IMAGES)
    expect(result).toMatchObject({ ok: true, extension: 'png' })
  })

  it('rejects a real PDF where the route only allows images', () => {
    const result = validateUpload(upload('doc.pdf', 'application/pdf'), PDF, IMAGES)
    expect(result.ok).toBe(false)
  })

  it('accepts a genuine image the route allows', () => {
    expect(validateUpload(upload('a.png', 'image/png'), PNG, IMAGES)).toMatchObject({
      ok: true,
      extension: 'png',
      mime: 'image/png',
    })
  })

  it('allows SVG only where a route opts in', () => {
    const policy = { allow: ['png', 'svg'], maxBytes: 1024 * 1024 }
    expect(validateUpload(upload('a.svg', 'image/svg+xml'), SVG_TEXT, policy)).toMatchObject({
      ok: true,
      extension: 'svg',
    })
  })

  it('refuses anything it cannot identify rather than trusting the client', () => {
    const junk = new Uint8Array([0x00, 0x01, 0x02, 0x03])
    const result = validateUpload(upload('x.png', 'image/png'), junk, IMAGES)
    expect(result.ok).toBe(false)
  })

  it('enforces the size limit before anything else', () => {
    const result = validateUpload(upload('a.png', 'image/png', 99_999_999), PNG, IMAGES)
    expect(result).toMatchObject({ ok: false, status: 413 })
  })
})

describe('fileResponseHeaders', () => {
  it('never lets a browser sniff past the declared type', () => {
    expect(fileResponseHeaders('a.png')['X-Content-Type-Options']).toBe('nosniff')
  })

  it('sandboxes every served upload', () => {
    const csp = fileResponseHeaders('a.png')['Content-Security-Policy']
    expect(csp).toContain("default-src 'none'")
    expect(csp).toContain('sandbox')
  })

  it('forces SVG to download rather than render as a document', () => {
    // Browsers never run scripts in an SVG loaded through <img>, so images keep
    // working. Following the URL directly is what had to stop being a page on
    // our origin.
    const headers = fileResponseHeaders('evil.svg')
    expect(headers['Content-Disposition']).toMatch(/^attachment;/)
    expect(headers['Content-Type']).toBe('image/svg+xml')
  })

  it.each([
    'html',
    'htm',
    'js',
    'xhtml',
    'exe',
  ])('refuses to name a content type for .%s', (ext) => {
    expect(fileResponseHeaders(`x.${ext}`)['Content-Type']).toBe('application/octet-stream')
  })

  it('renders ordinary images inline', () => {
    for (const name of ['a.png', 'a.jpg', 'a.webp', 'a.avif']) {
      expect(fileResponseHeaders(name)['Content-Disposition']).toMatch(/^inline;/)
    }
  })

  it('downloads documents that can carry script or markup', () => {
    for (const name of ['a.pdf', 'a.csv', 'a.txt']) {
      expect(fileResponseHeaders(name)['Content-Disposition']).toMatch(/^attachment;/)
    }
  })

  it('cannot be talked into injecting a second header', () => {
    const headers = fileResponseHeaders('a"\r\nX-Injected: yes\r\n.png')
    expect(headers['Content-Disposition']).not.toContain('\r')
    expect(headers['Content-Disposition']).not.toContain('\n')
    expect(headers['Content-Disposition']).not.toContain('X-Injected: yes')
  })
})

describe('sanitizeFilename', () => {
  it('keeps ordinary names readable', () => {
    expect(sanitizeFilename('invoice-2026.pdf')).toBe('invoice-2026.pdf')
  })

  it('strips quotes, separators and control characters', () => {
    expect(sanitizeFilename('a"b/c\\d\re\nf.png')).toBe('a_b_c_d_e_f.png')
  })

  it('never returns an empty name', () => {
    expect(sanitizeFilename('///')).toBe('___')
    expect(sanitizeFilename('')).toBe('file')
  })
})

describe('storedExtension', () => {
  it('reads the last extension, lowercased', () => {
    expect(storedExtension('a.tar.GZ')).toBe('gz')
    expect(storedExtension('IMAGE.PNG')).toBe('png')
  })

  it('returns empty for a name with no extension', () => {
    expect(storedExtension('noextension')).toBe('')
  })
})
