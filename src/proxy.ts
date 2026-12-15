import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { REQUEST_ID_HEADER, createCorrelationId, sanitizeRequestId } from '@/lib/request-id'
import { CLIENT_IP_HEADER, resolveClientIp } from '@/lib/client-ip'

export async function proxy(request: NextRequest) {
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-pathname', request.nextUrl.pathname)

  // One trustworthy client address for rate limiting and audit, resolved
  // once here. Always overwritten, so a client cannot supply its own.
  requestHeaders.delete(CLIENT_IP_HEADER)
  const clientIp = resolveClientIp(request.headers)
  if (clientIp) requestHeaders.set(CLIENT_IP_HEADER, clientIp)

  const requestId =
    sanitizeRequestId(request.headers.get(REQUEST_ID_HEADER)) ?? createCorrelationId()
  requestHeaders.set(REQUEST_ID_HEADER, requestId)

  // Only intercept auth API routes for email login/signup
  if (
    request.method === 'POST' &&
    (request.nextUrl.pathname.endsWith('/api/public/auth/sign-in/email') ||
      request.nextUrl.pathname.endsWith('/api/public/auth/sign-up/email'))
  ) {
    const secret = process.env.TURNSTILE_SECRET_KEY
    const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

    /**
     * Enforce only when Turnstile is configured on *both* sides.
     *
     * The sign-in and sign-up forms render the widget on
     * NEXT_PUBLIC_TURNSTILE_SITE_KEY, while this check ran on
     * TURNSTILE_SECRET_KEY alone. An environment holding the secret but not
     * the site key therefore demanded a token no client could produce, and
     * every email sign-in and sign-up failed with an opaque 400 -- a total
     * auth outage from one missing variable.
     *
     * Failing open on a half-configured environment gives away nothing an
     * attacker could not already take: setting these needs env access, and
     * anyone with that can clear the secret just as easily. The outage is the
     * more expensive failure, so both halves must agree before this bites.
     */
    if (secret && siteKey) {
      const token = request.headers.get('x-turnstile-token')

      if (!token) {
        return NextResponse.json(
          { error: 'Missing Cloudflare Turnstile security token' },
          { status: 400 }
        )
      }

      try {
        const formData = new FormData()
        formData.append('secret', secret)
        formData.append('response', token)

        // Pass the client's IP if available
        if (clientIp) {
          formData.append('remoteip', clientIp)
        }

        const cfRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST',
          body: formData,
        })

        const data = await cfRes.json()

        if (!data.success) {
          return NextResponse.json(
            { error: 'Security verification failed. Please refresh and try again.' },
            { status: 400 }
          )
        }
      } catch (err) {
        return NextResponse.json(
          { error: 'Security service unavailable. Please try again later.' },
          { status: 500 }
        )
      }
    }
  }

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  })
  response.headers.set(REQUEST_ID_HEADER, requestId)
  return response
}

export const config = {
  matcher: [
    // Combine both matchers: API auth and everything else
    '/api/public/auth/:path*',
    '/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff|woff2|ttf|eot)$).*)',
  ],
}
