import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

const DEMO_PUBLIC_ROUTES_ENABLED = false

export async function GET(request: Request) {
  if (!DEMO_PUBLIC_ROUTES_ENABLED) {
    return NextResponse.redirect(new URL('/auth/sign-in', request.url), 302)
  }

  const url = new URL(request.url)
  const redirectParam = url.searchParams.get('redirect') || url.searchParams.get('returnTo') || ''
  const loginUrl = new URL('/api/demo/login', request.url)
  if (redirectParam) {
    loginUrl.searchParams.set('redirect', redirectParam)
  }
  return NextResponse.redirect(loginUrl, 302)
}
