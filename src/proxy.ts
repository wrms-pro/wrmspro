import { NextResponse, type NextRequest } from 'next/server'
import { REQUEST_ID_HEADER } from '@/lib/request-id'

// Expose the request pathname to server components and route handlers
// via an internal `x-pathname` header. next-intl's request config uses
// this to detect customer-facing routes and apply forced locales.
export function proxy(request: NextRequest) {
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-pathname', request.nextUrl.pathname)

  // One id per request, so every log line, audit entry and error reference
  // produced while serving it can be tied back together. An upstream proxy or
  // load balancer may already have assigned one -- keep it, so the trace spans
  // the whole hop rather than restarting here.
  const requestId = request.headers.get(REQUEST_ID_HEADER) ?? crypto.randomUUID()
  requestHeaders.set(REQUEST_ID_HEADER, requestId)

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  })
  // Echoed back so a user reporting a problem, or a browser network log, names
  // the same request the server logged.
  response.headers.set(REQUEST_ID_HEADER, requestId)
  return response
}

export const config = {
  matcher: [
    // Everything except static files, images, and Next internals
    '/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff|woff2|ttf|eot)$).*)',
  ],
}
