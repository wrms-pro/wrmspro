import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: {
    user: {
      findUnique: vi.fn().mockResolvedValue({
        isSuperAdmin: false,
        emailVerified: true,
        name: 'Workshop Owner',
        email: 'owner@autocare.com.au',
      }),
      findFirst: vi.fn(),
    },
    account: {
      findFirst: vi.fn(),
    },
    verification: {
      upsert: vi.fn(),
    },
    session: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}))

vi.mock('@/lib/auth', () => ({
  auth: {
    api: {
      getSession: vi.fn(),
      verifyPassword: vi.fn(),
    },
  },
}))

vi.mock('@/lib/email', () => ({
  sendMail: vi.fn().mockResolvedValue({ messageId: 'msg-1' }),
  getFromAddress: vi.fn().mockResolvedValue('noreply@wrmspro.com.au'),
}))

vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
}))

import { parseUserAgent } from '@/features/settings/Lib/userAgent'
import {
  listUserSessions,
  revokeUserSession,
  revokeOtherUserSessions,
  requestEmailChange,
} from '@/features/settings/Actions/accountActions'
import { getCachedSession, getCachedMembership } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { auth } from '@/lib/auth'

const mockGetCachedSession = vi.mocked(getCachedSession)
const mockGetCachedMembership = vi.mocked(getCachedMembership)
const mockDb = vi.mocked(db)
const mockAuth = vi.mocked(auth)

describe('Account Settings — Active Sessions Parity', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetCachedSession.mockResolvedValue({
      user: { id: 'user-123', email: 'owner@autocare.com.au', name: 'Workshop Owner' },
      session: { id: 'sess-curr', token: 'token-curr', activeOrganizationId: 'org-123' },
    } as any)
    mockGetCachedMembership.mockResolvedValue({
      organizationId: 'org-123',
      role: 'owner',
      customRole: null,
    } as any)
    mockAuth.api.getSession.mockResolvedValue({
      user: { id: 'user-123', email: 'owner@autocare.com.au' },
      session: { id: 'sess-curr', token: 'token-curr' },
    } as any)
  })

  describe('parseUserAgent helper', () => {
    it('detects Windows and Chrome desktop', () => {
      const ua =
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      const parsed = parseUserAgent(ua)
      expect(parsed.browser).toBe('Google Chrome')
      expect(parsed.os).toBe('Windows')
      expect(parsed.deviceType).toBe('desktop')
    })

    it('detects macOS and Safari', () => {
      const ua =
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15'
      const parsed = parseUserAgent(ua)
      expect(parsed.browser).toBe('Apple Safari')
      expect(parsed.os).toBe('macOS')
      expect(parsed.deviceType).toBe('desktop')
    })

    it('detects iPhone and mobile Safari', () => {
      const ua =
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1'
      const parsed = parseUserAgent(ua)
      expect(parsed.browser).toBe('Apple Safari')
      expect(parsed.os).toBe('iOS')
      expect(parsed.deviceType).toBe('mobile')
    })
  })

  describe('listUserSessions', () => {
    it('lists active sessions and accurately tags isCurrent', async () => {
      const now = new Date()
      mockDb.session.findMany.mockResolvedValue([
        {
          id: 'sess-1',
          token: 'token-curr',
          userId: 'user-123',
          ipAddress: '203.0.113.1',
          userAgent:
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          createdAt: now,
          updatedAt: now,
          expiresAt: new Date(Date.now() + 86400000),
        },
        {
          id: 'sess-2',
          token: 'token-other',
          userId: 'user-123',
          ipAddress: '203.0.113.2',
          userAgent:
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1',
          createdAt: now,
          updatedAt: now,
          expiresAt: new Date(Date.now() + 86400000),
        },
      ] as any)

      const res = await listUserSessions()
      expect(res.success).toBe(true)
      expect(res.data).toHaveLength(2)
      expect(res.data![0].isCurrent).toBe(true)
      expect(res.data![0].browser).toBe('Google Chrome')
      expect(res.data![1].isCurrent).toBe(false)
      expect(res.data![1].deviceType).toBe('mobile')
    })
  })

  describe('revokeUserSession', () => {
    it('successfully revokes a session owned by the authenticated user', async () => {
      mockDb.session.findFirst.mockResolvedValue({
        id: 'sess-target',
        userId: 'user-123',
      } as any)
      mockDb.session.delete.mockResolvedValue({ id: 'sess-target' } as any)

      const res = await revokeUserSession('sess-target')
      expect(res.success).toBe(true)
      expect(mockDb.session.delete).toHaveBeenCalledWith({ where: { id: 'sess-target' } })
    })

    it('rejects revocation if session does not belong to user', async () => {
      mockDb.session.findFirst.mockResolvedValue(null)

      const res = await revokeUserSession('sess-unowned')
      expect(res.success).toBe(false)
      expect(res.error).toMatch(/not authorized/i)
      expect(mockDb.session.delete).not.toHaveBeenCalled()
    })
  })

  describe('revokeOtherUserSessions', () => {
    it('revokes all sessions except the current session token', async () => {
      mockDb.session.deleteMany.mockResolvedValue({ count: 3 } as any)

      const res = await revokeOtherUserSessions()
      expect(res.success).toBe(true)
      expect(res.data?.count).toBe(3)
      expect(mockDb.session.deleteMany).toHaveBeenCalledWith({
        where: {
          userId: 'user-123',
          NOT: { token: 'token-curr' },
        },
      })
    })
  })

  describe('Clean State Parity & Profile / Email Verification', () => {
    it('allows a clean state user to request an email change without admin permission checks', async () => {
      // Simulate standard member in clean state workshop (no special customRole permissions)
      mockGetCachedMembership.mockResolvedValue({
        organizationId: 'org-clean-state',
        role: 'member',
        customRole: null,
      } as any)
      mockDb.account.findFirst.mockResolvedValue({ id: 'cred-1' } as any)
      mockAuth.api.verifyPassword.mockResolvedValue({} as any)
      mockDb.user.findFirst.mockResolvedValue(null)
      mockDb.user.findUnique.mockResolvedValue({
        id: 'user-123',
        name: 'Clean State Mechanic',
        email: 'mechanic@newcleanworkshop.com.au',
      } as any)
      mockDb.verification.upsert.mockResolvedValue({} as any)

      const res = await requestEmailChange({
        email: 'newemail@newcleanworkshop.com.au',
        currentPassword: 'CurrentPassword123!',
      })

      expect(res.success).toBe(true)
      expect(res.data).toEqual({ sent: true })
      expect(mockDb.verification.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { identifier: 'email-change:user-123' },
        })
      )
    })

    it('rejects email change when current password is wrong', async () => {
      mockDb.account.findFirst.mockResolvedValue({ id: 'cred-1' } as any)
      mockAuth.api.verifyPassword.mockRejectedValue(new Error('Invalid password'))

      const res = await requestEmailChange({
        email: 'different@workshop.com.au',
        currentPassword: 'WrongPassword!',
      })

      expect(res.success).toBe(false)
      expect(res.error).toMatch(/current password is incorrect/i)
      expect(mockDb.verification.upsert).not.toHaveBeenCalled()
    })
  })
})
