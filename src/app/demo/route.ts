import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const loginUrl = new URL('/api/demo/login', request.url)
  return NextResponse.redirect(loginUrl, 302)
}
