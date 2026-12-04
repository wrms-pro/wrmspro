import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { rateLimit } from '@/lib/rate-limit'
import { createWebAuthnChallenge, resolveRpInfo } from '@/lib/passkey.server'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const limited = await rateLimit(request, { limit: 20, windowMs: 60_000 })
  if (limited) return limited

  try {
    const body = (await request.json().catch(() => ({}))) as { email?: string }
    const origin = request.headers.get('origin')
    const { rpId } = resolveRpInfo(origin)
    const challenge = await createWebAuthnChallenge('authentication')

    let allowCredentials: Array<{ id: string; type: 'public-key'; transports?: string[] }> = []
    if (body.email?.trim()) {
      const user = await db.user.findUnique({
        where: { email: body.email.trim().toLowerCase() },
        select: { id: true },
      })
      if (user) {
        const creds = await db.passkey.findMany({
          where: { userId: user.id },
          select: { credentialID: true, transports: true },
          take: 50,
        })
        allowCredentials = creds.map((c) => ({
          id: c.credentialID,
          type: 'public-key' as const,
          ...(c.transports ? { transports: c.transports.split(',') } : {}),
        }))
      }
    }

    return NextResponse.json({
      challenge,
      rpId,
      timeout: 60000,
      userVerification: 'preferred',
      allowCredentials,
    })
  } catch {
    return NextResponse.json({ error: 'Unable to prepare passkey sign-in' }, { status: 500 })
  }
}
