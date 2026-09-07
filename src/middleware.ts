import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export async function middleware(request: NextRequest) {
  // Only intercept auth API routes for email login/signup
  if (
    request.method === 'POST' &&
    (request.nextUrl.pathname.endsWith('/api/public/auth/sign-in/email') ||
     request.nextUrl.pathname.endsWith('/api/public/auth/sign-up/email'))
  ) {
    const secret = process.env.TURNSTILE_SECRET_KEY

    // If Turnstile is enabled in the environment, enforce it
    if (secret) {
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
        const ip = request.headers.get('x-real-ip') || request.headers.get('cf-connecting-ip') || request.ip
        if (ip) {
          formData.append('remoteip', ip)
        }

        const cfRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST',
          body: formData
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

  return NextResponse.next()
}

export const config = {
  matcher: '/api/public/auth/:path*',
}
