import { createHash, generateKeyPairSync, sign as cryptoSign } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  mockMemberSigUpsert: vi.fn(),
  mockMemberSigDeleteMany: vi.fn(),
  mockMemberSigFindUnique: vi.fn(),
  mockAuditCreate: vi.fn(),
  mockPasskeyFindMany: vi.fn(),
  mockPasskeyFindFirst: vi.fn(),
  mockPasskeyUpdate: vi.fn(),
  mockPasskeyDelete: vi.fn(),
}))

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn(async (_orgId: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      memberSignature: {
        upsert: mocks.mockMemberSigUpsert,
        deleteMany: mocks.mockMemberSigDeleteMany,
        findUnique: mocks.mockMemberSigFindUnique,
      },
      auditLog: { create: mocks.mockAuditCreate },
    })
  ),
  withPlatformScope: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: {
    user: {
      findUnique: vi.fn().mockResolvedValue({ isSuperAdmin: false, emailVerified: true }),
    },
    passkey: {
      findMany: mocks.mockPasskeyFindMany,
      findFirst: mocks.mockPasskeyFindFirst,
      update: mocks.mockPasskeyUpdate,
      delete: mocks.mockPasskeyDelete,
    },
    verification: {
      create: vi.fn(),
      findUnique: vi.fn(),
      delete: vi.fn(),
    },
    auditLog: {
      create: mocks.mockAuditCreate,
    },
  },
}))

vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn().mockResolvedValue(undefined),
  logAuditAfterResponse: vi.fn(),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
}))

import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import {
  deletePasskey,
  listMyPasskeys,
  renamePasskey,
} from '@/features/settings/Actions/passkeyActions'
import {
  deleteMemberSignature,
  saveMemberSignature,
} from '@/features/signatures/Actions/signatureActions'
import { bufferToBase64Url, coseKeyToSpkiPem, verifyWebAuthnAssertion } from '@/lib/passkey.server'

describe('Account Signature & Passkeys', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getCachedSession).mockResolvedValue({
      user: { id: 'user-1', name: 'Alex Mechanic', email: 'alex@workshop.com.au' },
      session: { id: 'sess-1', token: 'tok-1' },
    } as never)
    vi.mocked(getCachedMembership).mockResolvedValue({
      organizationId: 'org-1',
      role: 'owner',
    } as never)
  })

  describe('Member Signature Actions', () => {
    it('saves a valid PNG data URI signature for the signed-in user', async () => {
      const validPng =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
      mocks.mockMemberSigUpsert.mockResolvedValue({ id: 'sig-1', signatureData: validPng })

      const res = await saveMemberSignature(validPng)
      expect(res.success).toBe(true)
      expect(mocks.mockMemberSigUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { organizationId_memberId: { organizationId: 'org-1', memberId: 'user-1' } },
        })
      )
    })

    it('rejects non-image signature payloads', async () => {
      const res = await saveMemberSignature('data:text/html;base64,PHNjcmlwdD4=')
      expect(res.success).toBe(false)
      expect(mocks.mockMemberSigUpsert).not.toHaveBeenCalled()
    })

    it('deletes the caller signature inside tenant scope', async () => {
      mocks.mockMemberSigDeleteMany.mockResolvedValue({ count: 1 })
      const res = await deleteMemberSignature()
      expect(res.success).toBe(true)
      expect(mocks.mockMemberSigDeleteMany).toHaveBeenCalledWith({
        where: { organizationId: 'org-1', memberId: 'user-1' },
      })
    })
  })

  describe('Passkey Cryptography & Management', () => {
    it('converts an EC2 P-256 COSE key and verifies a WebAuthn assertion signature', () => {
      const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
      const jwk = publicKey.export({ format: 'jwk' })
      const xBuf = Buffer.from(jwk.x!, 'base64url')
      const yBuf = Buffer.from(jwk.y!, 'base64url')

      const coseMap = new Map<unknown, unknown>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, xBuf],
        [-3, yBuf],
      ])

      const { pem, alg } = coseKeyToSpkiPem(coseMap)
      expect(alg).toBe('ES256')
      expect(pem).toContain('BEGIN PUBLIC KEY')

      const challenge = 'test-challenge-123'
      const rpId = 'www.wrmspro.com.au'
      const origin = 'https://www.wrmspro.com.au'
      const clientDataJSON = bufferToBase64Url(
        Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin }))
      )

      const rpHash = createHash('sha256').update(rpId).digest()
      const flagsAndCounter = Buffer.alloc(5)
      flagsAndCounter[0] = 0x05
      flagsAndCounter.writeUInt32BE(2, 1)
      const authData = Buffer.concat([rpHash, flagsAndCounter])

      const clientDataHash = createHash('sha256')
        .update(Buffer.from(clientDataJSON, 'base64url'))
        .digest()
      const payload = Buffer.concat([authData, clientDataHash])
      const signature = cryptoSign('sha256', payload, privateKey)

      const result = verifyWebAuthnAssertion({
        storedPublicKey: JSON.stringify({ pem, alg }),
        storedCounter: 1,
        clientDataJSON,
        authenticatorData: bufferToBase64Url(authData),
        signature: bufferToBase64Url(signature),
        expectedChallenge: challenge,
        rpId,
        expectedOrigins: [origin],
      })

      expect(result.newCounter).toBe(2)
    })

    it('lists, renames, and deletes only passkeys owned by the caller', async () => {
      mocks.mockPasskeyFindMany.mockResolvedValue([
        {
          id: 'pk-1',
          name: 'Work MacBook',
          deviceType: 'multiDevice',
          backedUp: true,
          createdAt: new Date('2026-12-01T00:00:00Z'),
        },
      ])

      const listRes = await listMyPasskeys()
      expect(listRes.success).toBe(true)
      expect(listRes.data).toHaveLength(1)
      expect(mocks.mockPasskeyFindMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'user-1' } })
      )

      mocks.mockPasskeyFindFirst.mockResolvedValue({ id: 'pk-1' })
      mocks.mockPasskeyUpdate.mockResolvedValue({
        id: 'pk-1',
        name: 'Counter YubiKey',
        deviceType: 'singleDevice',
        backedUp: false,
        createdAt: new Date(),
      })

      const renameRes = await renamePasskey('pk-1', 'Counter YubiKey')
      expect(renameRes.success).toBe(true)
      expect(renameRes.data?.name).toBe('Counter YubiKey')

      mocks.mockPasskeyDelete.mockResolvedValue({ id: 'pk-1' })
      const delRes = await deletePasskey('pk-1')
      expect(delRes.success).toBe(true)
    })
  })
})
