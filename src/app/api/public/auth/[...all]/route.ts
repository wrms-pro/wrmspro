import { NextResponse, after } from 'next/server'
import { auth } from '@/lib/auth'
import { isDemoMode } from '@/lib/demo'
import { rateLimit } from '@/lib/rate-limit'
import { toNextJsHandler } from 'better-auth/next-js'
import { db } from '@/lib/db'
import { logAudit } from '@/lib/audit'

const { POST: authPOST, GET } = toNextJsHandler(auth)

// Path prefixes that need stricter rate limits.
// Better-auth registers sub-paths like /sign-in/email, /sign-up/email,
// /two-factor/verify-totp, etc., so we match by prefix.
const strictPrefixes: { prefix: string; limit: number; windowMs: number }[] = [
  { prefix: '/api/public/auth/sign-in', limit: 10, windowMs: 60_000 },
  { prefix: '/api/public/auth/two-factor/verify', limit: 10, windowMs: 60_000 },
  { prefix: '/api/public/auth/sign-up', limit: 5, windowMs: 60_000 },
  { prefix: '/api/public/auth/request-password-reset', limit: 5, windowMs: 60_000 },
  { prefix: '/api/public/auth/reset-password', limit: 5, windowMs: 60_000 },
]

const authAuditPrefixes = ['/api/public/auth/sign-in', '/api/public/auth/two-factor/verify']

// better-auth's own endpoints bypass server actions, so demoGuard() never sees
// them. Without this, a demo visitor can change the shared demo user's
// password or enroll 2FA on it, locking the demo for everyone until
// the next reset.
const demoBlockedPrefixes = [
  '/api/public/auth/change-password',
  '/api/public/auth/set-password',
  '/api/public/auth/two-factor',
]

const defaultConfig = { limit: 30, windowMs: 60_000 }

function getRequestIp(request: Request): string | null {
  // Same precedence as lib/rate-limit.ts: Cloudflare's header cannot be forged
  // by clients on proxied traffic; the first x-forwarded-for entry can.
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-real-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    null
  )
}

async function POST(request: Request) {
  const { pathname } = new URL(request.url)

  if (isDemoMode && demoBlockedPrefixes.some((p) => pathname.startsWith(p))) {
    return NextResponse.json(
      {
        error:
          'This action is disabled on the demo. Install WRMS Pro on your own server to use it.',
      },
      { status: 403 }
    )
  }

  const config = strictPrefixes.find((p) => pathname.startsWith(p.prefix)) ?? defaultConfig
  const limited = await rateLimit(request, config)
  if (limited) return limited

  // Enforce password complexity
  const isPasswordUpdatePath =
    pathname.startsWith('/api/public/auth/sign-up/email') ||
    pathname.startsWith('/api/public/auth/change-password') ||
    pathname.startsWith('/api/public/auth/reset-password')

  if (isPasswordUpdatePath) {
    try {
      const cloned = request.clone()
      const body = await cloned.json()
      const pass = body.password || body.newPassword
      if (pass) {
        if (
          pass.length < 8 ||
          !/[A-Z]/.test(pass) ||
          !/[a-z]/.test(pass) ||
          !/[0-9]/.test(pass) ||
          !/[^A-Za-z0-9]/.test(pass)
        ) {
          return NextResponse.json(
            {
              message:
                'Password must be at least 8 characters and include uppercase, lowercase, numbers, and special characters.',
            },
            { status: 400 }
          )
        }
      }
    } catch {
      // Ignore JSON parse error; better-auth will handle it or it's a non-JSON request
    }
  }

  const isAuthAttempt = authAuditPrefixes.some((p) => pathname.startsWith(p))

  if (isAuthAttempt) {
    // Clone body before better-auth consumes it
    const cloned = request.clone()
    const response = await authPOST(request)

    // Log failed authentication attempts (fire-and-forget to avoid timing side-channels)
    if (!response.ok) {
      const ip = getRequestIp(cloned)
      const userAgent = cloned.headers.get('user-agent')
      const status = response.status
      after(async () => {
        try {
          const body = await cloned.json().catch(() => null)
          const rawEmail = body?.email
          // Sanitize: must be a string, cap length to prevent log pollution
          const email =
            typeof rawEmail === 'string' && rawEmail.length <= 255 ? rawEmail : 'unknown'
          // Try to find user to attach userId
          const user =
            email !== 'unknown'
              ? await db.user.findFirst({ where: { email }, select: { id: true } })
              : null
          const membership = user
            ? await db.organizationMember.findFirst({
                where: { userId: user.id },
                select: { organizationId: true },
              })
            : null
          await logAudit(
            { userId: user?.id ?? '', organizationId: membership?.organizationId ?? '' },
            {
              action: 'auth.loginFailed',
              message: `Failed login attempt for ${email}`,
              metadata: { email, statusCode: status, path: pathname },
              ip,
              userAgent,
            }
          )
        } catch {
          /* best-effort */
        }
      })
    }

    return response
  }

  return authPOST(request)
}

export { GET, POST }
