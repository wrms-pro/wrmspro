'use server'

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { db } from '@/lib/db'
import { withAuth } from '@/lib/with-auth'
import { demoGuard } from '@/lib/demo'
import {
  base64UrlToBuffer,
  bufferToBase64Url,
  createWebAuthnChallenge,
  consumeWebAuthnChallenge,
  resolveRpInfo,
  verifyAndParseAttestation,
} from '@/lib/passkey.server'

export interface PasskeySummary {
  id: string
  name: string | null
  deviceType: string
  backedUp: boolean
  createdAt: Date
}

export async function listMyPasskeys() {
  return withAuth(
    async ({ userId }) => {
      return db.passkey.findMany({
        where: { userId },
        select: {
          id: true,
          name: true,
          deviceType: true,
          backedUp: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      })
    },
    { skipSubscriptionCheck: true, readOnly: true }
  )
}

export async function beginPasskeyRegistration() {
  return withAuth(
    async ({ userId }) => {
      demoGuard()

      const [user, existing] = await Promise.all([
        db.user.findUnique({
          where: { id: userId },
          select: { id: true, email: true, name: true },
        }),
        db.passkey.findMany({
          where: { userId },
          select: { credentialID: true, transports: true },
          take: 50,
        }),
      ])
      if (!user) throw new Error('User not found')

      const reqHeaders = await headers()
      const origin = reqHeaders.get('origin') || reqHeaders.get('x-forwarded-host')
      const { rpId } = resolveRpInfo(
        origin?.startsWith('http') ? origin : origin ? `https://${origin}` : null
      )

      const challenge = await createWebAuthnChallenge('registration', userId)

      return {
        challenge,
        rp: {
          name: 'WRMS Pro',
          id: rpId,
        },
        user: {
          id: bufferToBase64Url(Buffer.from(user.id, 'utf8')),
          name: user.email,
          displayName: user.name || user.email,
        },
        pubKeyCredParams: [
          { alg: -7, type: 'public-key' as const },
          { alg: -257, type: 'public-key' as const },
        ],
        timeout: 60000,
        attestation: 'none' as const,
        excludeCredentials: existing.map((cred) => ({
          id: cred.credentialID,
          type: 'public-key' as const,
          ...(cred.transports ? { transports: cred.transports.split(',') } : {}),
        })),
        authenticatorSelection: {
          residentKey: 'preferred' as const,
          userVerification: 'preferred' as const,
        },
      }
    },
    { skipSubscriptionCheck: true }
  )
}

const finishRegistrationSchema = z.object({
  id: z.string().min(1),
  rawId: z.string().min(1),
  name: z.string().trim().max(80).optional(),
  transports: z.array(z.string()).optional(),
  response: z.object({
    clientDataJSON: z.string().min(1),
    attestationObject: z.string().min(1),
  }),
})

export async function finishPasskeyRegistration(input: unknown) {
  return withAuth(
    async ({ userId }) => {
      demoGuard()
      const data = finishRegistrationSchema.parse(input)

      const clientData = JSON.parse(
        base64UrlToBuffer(data.response.clientDataJSON).toString('utf8')
      ) as { challenge?: string; origin?: string }

      const challengeStr = clientData.challenge
      if (!challengeStr) throw new Error('Missing WebAuthn challenge')

      const storedChallenge = await consumeWebAuthnChallenge('registration', challengeStr)
      if (!storedChallenge || storedChallenge.userId !== userId) {
        throw new Error('Passkey registration session expired. Please try again.')
      }

      const reqHeaders = await headers()
      const origin = reqHeaders.get('origin') || clientData.origin || null
      const { rpId, expectedOrigins } = resolveRpInfo(origin)

      const parsed = verifyAndParseAttestation({
        clientDataJSON: data.response.clientDataJSON,
        attestationObject: data.response.attestationObject,
        expectedChallenge: challengeStr,
        rpId,
        expectedOrigins,
      })

      const created = await db.passkey.create({
        data: {
          userId,
          name: data.name || null,
          credentialID: parsed.credentialID,
          publicKey: parsed.publicKeyJson,
          counter: parsed.counter,
          deviceType: parsed.deviceType,
          backedUp: parsed.backedUp,
          transports: data.transports?.join(',') || null,
          aaguid: parsed.aaguid,
        },
        select: {
          id: true,
          name: true,
          deviceType: true,
          backedUp: true,
          createdAt: true,
        },
      })

      revalidatePath('/settings/account')
      return created
    },
    {
      skipSubscriptionCheck: true,
      audit: ({ result }) => ({
        action: 'passkey.register',
        entity: 'Passkey',
        entityId: result.id,
        details: { key: 'passkey_register', params: { name: result.name ?? 'Passkey' } },
      }),
    }
  )
}

export async function renamePasskey(passkeyId: string, name: string) {
  return withAuth(
    async ({ userId }) => {
      demoGuard()
      const cleanName = z.string().trim().min(1).max(80).parse(name)
      const existing = await db.passkey.findFirst({
        where: { id: passkeyId, userId },
        select: { id: true },
      })
      if (!existing) throw new Error('Passkey not found')

      const updated = await db.passkey.update({
        where: { id: passkeyId },
        data: { name: cleanName },
        select: { id: true, name: true, deviceType: true, backedUp: true, createdAt: true },
      })
      revalidatePath('/settings/account')
      return updated
    },
    {
      skipSubscriptionCheck: true,
      audit: ({ result }) => ({
        action: 'passkey.rename',
        entity: 'Passkey',
        entityId: result.id,
        details: { key: 'passkey_rename', params: { name: result.name ?? '' } },
      }),
    }
  )
}

export async function deletePasskey(passkeyId: string) {
  return withAuth(
    async ({ userId }) => {
      demoGuard()
      const existing = await db.passkey.findFirst({
        where: { id: passkeyId, userId },
        select: { id: true },
      })
      if (!existing) throw new Error('Passkey not found')

      await db.passkey.delete({ where: { id: passkeyId } })
      revalidatePath('/settings/account')
      return { deleted: true, id: passkeyId }
    },
    {
      skipSubscriptionCheck: true,
      audit: ({ result }) => ({
        action: 'passkey.delete',
        entity: 'Passkey',
        entityId: result.id,
        details: { key: 'passkey_delete' },
      }),
    }
  )
}
