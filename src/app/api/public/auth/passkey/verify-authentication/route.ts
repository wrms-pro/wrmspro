import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { rateLimit } from '@/lib/rate-limit'
import {
  base64UrlToBuffer,
  consumeWebAuthnChallenge,
  resolveRpInfo,
  verifyWebAuthnAssertion,
} from '@/lib/passkey.server'
import { serializeSignedCookie } from 'better-call'

export const dynamic = 'force-dynamic'

const verifySchema = z.object({
  id: z.string().min(1),
  rawId: z.string().min(1),
  response: z.object({
    clientDataJSON: z.string().min(1),
    authenticatorData: z.string().min(1),
    signature: z.string().min(1),
  }),
})

export async function POST(request: Request) {
  const limited = await rateLimit(request, { limit: 15, windowMs: 60_000 })
  if (limited) return limited

  try {
    const body = verifySchema.parse(await request.json())
    const clientData = JSON.parse(
      base64UrlToBuffer(body.response.clientDataJSON).toString('utf8')
    ) as { challenge?: string; origin?: string }

    if (!clientData.challenge) {
      return NextResponse.json({ error: 'Missing challenge' }, { status: 400 })
    }

    const validChallenge = await consumeWebAuthnChallenge('authentication', clientData.challenge)
    if (!validChallenge) {
      return NextResponse.json({ error: 'Passkey session expired' }, { status: 400 })
    }

    const passkey = await db.passkey.findUnique({
      where: { credentialID: body.rawId },
      include: { user: true },
    })
    if (!passkey) {
      return NextResponse.json({ error: 'Passkey not recognized' }, { status: 401 })
    }

    const origin = request.headers.get('origin') || clientData.origin || null
    const { rpId, expectedOrigins } = resolveRpInfo(origin)

    const { newCounter } = verifyWebAuthnAssertion({
      storedPublicKey: passkey.publicKey,
      storedCounter: passkey.counter,
      clientDataJSON: body.response.clientDataJSON,
      authenticatorData: body.response.authenticatorData,
      signature: body.response.signature,
      expectedChallenge: clientData.challenge,
      rpId,
      expectedOrigins,
    })

    await db.passkey.update({
      where: { id: passkey.id },
      data: { counter: newCounter },
    })

    const ctx = await auth.$context
    const session = await ctx.internalAdapter.createSession(passkey.userId)
    if (!session) {
      return NextResponse.json({ error: 'Could not create session' }, { status: 500 })
    }

    const cookieConfig = ctx.authCookies.sessionToken
    const signedValue = await serializeSignedCookie(
      cookieConfig.name,
      session.token,
      ctx.secret,
      cookieConfig.attributes
    )

    const response = NextResponse.json({
      success: true,
      user: {
        id: passkey.user.id,
        email: passkey.user.email,
        name: passkey.user.name,
      },
    })
    response.headers.append('set-cookie', signedValue)
    return response
  } catch {
    return NextResponse.json({ error: 'Passkey authentication failed' }, { status: 401 })
  }
}
