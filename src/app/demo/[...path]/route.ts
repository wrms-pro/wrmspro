import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params
  const targetSubpath = path && path.length > 0 ? `/${path.join('/')}` : '/dashboard'
  const loginUrl = new URL('/api/demo/login', request.url)
  loginUrl.searchParams.set('redirect', targetSubpath)
  return NextResponse.redirect(loginUrl, 302)
}
