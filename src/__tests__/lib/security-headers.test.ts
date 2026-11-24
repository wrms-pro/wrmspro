import { describe, expect, it } from 'vitest'
import {
  baseSecurityHeaders,
  contentSecurityPolicy,
  cspHeaderKey,
  storageOrigins,
} from '@/lib/security-headers'

function asMap(headers: Array<{ key: string; value: string }>) {
  return Object.fromEntries(headers.map((h) => [h.key, h.value]))
}

function directives(csp: string) {
  return Object.fromEntries(
    csp.split('; ').map((part) => {
      const [name, ...values] = part.split(' ')
      return [name, values.join(' ')]
    })
  )
}

describe('baseSecurityHeaders', () => {
  it('sets the headers that were previously on one share route only', () => {
    const headers = asMap(baseSecurityHeaders())
    expect(headers['X-Content-Type-Options']).toBe('nosniff')
    expect(headers['X-Frame-Options']).toBe('DENY')
  })

  it('does not leak share and portal tokens through the Referer', () => {
    // Those URLs carry a capability token in the path. A full-path Referer
    // would hand it to any third party the customer clicks through to.
    const headers = asMap(baseSecurityHeaders())
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin')
  })

  it('keeps the camera, which barcode scanning needs, and drops the rest', () => {
    const policy = asMap(baseSecurityHeaders())['Permissions-Policy']
    expect(policy).toContain('camera=(self)')
    expect(policy).toContain('microphone=()')
    expect(policy).toContain('geolocation=()')
  })

  it('sends HSTS only in production', () => {
    expect(asMap(baseSecurityHeaders({ isProduction: false }))).not.toHaveProperty(
      'Strict-Transport-Security'
    )
    // Sent over plain HTTP it would pin localhost to HTTPS in a developer's
    // browser and be awkward to undo.
    expect(
      asMap(baseSecurityHeaders({ isProduction: true }))['Strict-Transport-Security']
    ).toContain('max-age=')
  })
})

describe('contentSecurityPolicy', () => {
  const csp = directives(contentSecurityPolicy())

  it('defaults to self and forbids plugin content', () => {
    expect(csp['default-src']).toBe("'self'")
    expect(csp['object-src']).toBe("'none'")
  })

  it('blocks the injection primitives that survive an XSS', () => {
    // An injected <base> retargets every relative URL; an injected form posts
    // credentials offsite. Both are cheap to close and independent of scripts.
    expect(csp['base-uri']).toBe("'self'")
    expect(csp['form-action']).toBe("'self'")
  })

  it('forbids framing, which is the clickjacking control', () => {
    expect(csp['frame-ancestors']).toBe("'none'")
  })

  it('allows the data and blob sources the app genuinely uses', () => {
    // data: for generated QR codes and embedded logos, blob: for client-side
    // image compression previews.
    expect(csp['img-src']).toContain('data:')
    expect(csp['img-src']).toContain('blob:')
  })

  it('allows the configured analytics host, not a hardcoded one', () => {
    const configured = directives(
      contentSecurityPolicy({ posthogHost: 'https://analytics.example.com/ingest' })
    )
    expect(configured['connect-src']).toContain('https://analytics.example.com')
    expect(configured['connect-src']).not.toContain('posthog')
  })

  it('falls back to the default host when the configured one is unusable', () => {
    for (const bad of [undefined, '', 'not a url']) {
      const result = directives(contentSecurityPolicy({ posthogHost: bad }))
      expect(result['connect-src']).toContain('https://us.i.posthog.com')
    }
  })

  it('does not permit eval', () => {
    expect(csp['script-src']).not.toContain('unsafe-eval')
  })

  it("still relies on 'unsafe-inline' for scripts, which is the known gap", () => {
    // Documented, not accidental: the App Router inlines hydration payloads.
    // Removing it needs per-request nonces threaded through the proxy, which
    // has to be validated against a running app. This test exists so the day
    // that changes, it is a deliberate edit and not a silent one.
    expect(csp['script-src']).toContain("'unsafe-inline'")
  })

  it('lets Cloudflare Turnstile load its script and render its frame', () => {
    // The sign-in page loads the widget; a policy that blocks it blocks sign-in.
    expect(csp['script-src']).toContain('https://challenges.cloudflare.com')
    expect(csp['frame-src']).toContain('https://challenges.cloudflare.com')
  })

  it('names a reporting endpoint, so report-only mode reports to someone', () => {
    expect(csp['report-uri']).toBe('/api/public/csp-report')
    expect(csp['report-to']).toBe('csp')
  })

  it('does not carry upgrade-insecure-requests, which report-only mode ignores', () => {
    expect(csp['upgrade-insecure-requests']).toBeUndefined()
  })
})

describe('cspHeaderKey', () => {
  it('reports rather than enforces by default', () => {
    // A CSP mistake is invisible until a page silently stops working, so the
    // policy ships report-only and is switched on per environment.
    expect(cspHeaderKey(false)).toBe('Content-Security-Policy-Report-Only')
  })

  it('enforces when explicitly switched on', () => {
    expect(cspHeaderKey(true)).toBe('Content-Security-Policy')
  })
})

describe('storage origins for signed file URLs', () => {
  const s3 = {
    STORAGE_SIGNED_REDIRECT: 'true',
    STORAGE_DRIVER: 's3',
    S3_BUCKET_NAME: 'shop-assets',
    S3_REGION: 'us-east-1',
  }

  it('adds nothing unless signed redirects are on with S3', () => {
    expect(storageOrigins({ ...s3, STORAGE_SIGNED_REDIRECT: undefined })).toEqual([])
    expect(storageOrigins({ ...s3, STORAGE_DRIVER: 'local' })).toEqual([])
  })

  it("allows only this bucket's hosts, not all of S3", () => {
    expect(storageOrigins(s3)).toEqual([
      'https://shop-assets.s3.amazonaws.com',
      'https://shop-assets.s3.us-east-1.amazonaws.com',
    ])
  })

  it('uses the origin of a custom endpoint, dropping any path', () => {
    expect(storageOrigins({ ...s3, S3_ENDPOINT: 'http://localhost:9000/some/path' })).toEqual([
      'http://localhost:9000',
    ])
  })

  it('lets images and video load from those hosts and nothing else', () => {
    const d = directives(contentSecurityPolicy({ storageOrigins: storageOrigins(s3) }))
    expect(d['img-src']).toContain('https://shop-assets.s3.amazonaws.com')
    expect(d['media-src']).toContain('https://shop-assets.s3.us-east-1.amazonaws.com')
    expect(d['script-src']).not.toContain('amazonaws')
    expect(d['connect-src']).not.toContain('amazonaws')
  })
})
