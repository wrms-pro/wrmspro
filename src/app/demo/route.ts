import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const url = new URL(request.url)
  const redirectParam = url.searchParams.get('redirect') || url.searchParams.get('returnTo') || ''
  const loginUrl = new URL('/api/demo/login', request.url)
  if (redirectParam) {
    loginUrl.searchParams.set('redirect', redirectParam)
  }
  return NextResponse.redirect(loginUrl, 302)
}
