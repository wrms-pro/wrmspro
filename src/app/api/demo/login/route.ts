import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { DEMO_USER_EMAIL, DEMO_USER_PASSWORD } from '@/lib/demo'
import { ensureDemoUser } from '@/lib/ensure-demo-user'
import { logger } from '@/lib/logger'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  return handleDemoBypass(request)
}

export async function POST(request: Request) {
  return handleDemoBypass(request)
}

async function handleDemoBypass(request: Request) {
  try {
    await ensureDemoUser()

    const authRes = await auth.api.signInEmail({
      body: {
        email: DEMO_USER_EMAIL,
        password: DEMO_USER_PASSWORD,
      },
      asResponse: true,
      headers: request.headers,
    })

    const redirectUrl = new URL('/dashboard', request.url)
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
        response.headers.set('set-cookie', singleCookie)
      }
    }

    return response
  } catch (err) {
    logger.error('Demo login bypass error', { error: err })
    return NextResponse.redirect(new URL('/dashboard', request.url), 302)
  }
}
