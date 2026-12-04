import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { DEMO_USER_EMAIL, DEMO_USER_PASSWORD } from '@/lib/demo'
import { ensureDemoUser } from '@/lib/ensure-demo-user'
import { logger } from '@/lib/logger'
import { rateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

const DEMO_PUBLIC_LOGIN_ENABLED = false

export async function GET(request: Request) {
  if (!DEMO_PUBLIC_LOGIN_ENABLED) {
    return NextResponse.redirect(new URL('/auth/sign-in', request.url), 302)
  }
  return handleDemoBypass(request)
}

export async function POST(request: Request) {
  if (!DEMO_PUBLIC_LOGIN_ENABLED) {
    return NextResponse.json({ error: 'Demo login is currently disabled' }, { status: 404 })
  }
  return handleDemoBypass(request)
}

async function handleDemoBypass(request: Request) {
  try {
    // Rate limit demo bypass requests to prevent denial of service (30 requests/minute per IP)
    const limited = await rateLimit(request, { limit: 30, windowMs: 60_000 })
    if (limited) return limited

    // Ensure demo user, credentials, organization, and membership exist
    await ensureDemoUser()

    const authRes = await auth.api.signInEmail({
      body: {
        email: DEMO_USER_EMAIL,
        password: DEMO_USER_PASSWORD,
      },
      asResponse: true,
      headers: request.headers,
    })

    // Resolve destination URL from search params
    const url = new URL(request.url)
    const redirectParam =
      url.searchParams.get('redirect') || url.searchParams.get('returnTo') || '/dashboard'
    const targetPath =
      redirectParam.startsWith('/') && !redirectParam.startsWith('//')
        ? redirectParam
        : '/dashboard'
    const redirectUrl = new URL(targetPath, request.url)
    const response = NextResponse.redirect(redirectUrl, 302)

    // Forward Set-Cookie headers from Better Auth
    const setCookieHeaders = authRes.headers.getSetCookie?.() || []
    if (setCookieHeaders.length > 0) {
      for (const cookie of setCookieHeaders) {
        response.headers.append('set-cookie', cookie)
      }
    } else {
      const singleCookie = authRes.headers.get('set-cookie')
      if (singleCookie) {
        response.headers.append('set-cookie', singleCookie)
      }
    }

    // Set demo indicator cookie for client components (append so Better Auth session cookies are not overwritten)
    response.headers.append(
      'set-cookie',
      'wrms_demo_active=true; Path=/; Max-Age=86400; SameSite=lax'
    )

    return response
  } catch (err) {
    logger.error('Demo login bypass error', { error: err })
    return NextResponse.redirect(new URL('/dashboard', request.url), 302)
  }
}
