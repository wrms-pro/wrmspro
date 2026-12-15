import { describe, expect, it, vi } from 'vitest'

const mockSession = { user: { id: 'user-1' } }
const mockMembership = {
  organizationId: 'org-test-1',
  role: 'owner',
}

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(async () => mockSession),
  getCachedMembership: vi.fn(async () => mockMembership),
}))

vi.mock('@/lib/cached-user', () => ({
  getCachedUserFlags: vi.fn(async () => ({ isSuperAdmin: false })),
}))

vi.mock('@/lib/client-ip', () => ({
  CLIENT_IP_HEADER: 'x-client-ip',
}))

vi.mock('next/headers', () => ({
  headers: vi.fn(
    async () =>
      new Headers({
        'x-request-id': 'WR-K7M4PX',
        'x-pathname': '/work-orders',
      })
  ),
}))

vi.mock('@/lib/request-context', () => ({
  requestLogger: vi.fn(async () => ({
    warn: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  })),
}))

vi.mock('@/lib/audit', () => ({
  logAuditAfterResponse: vi.fn(),
}))

vi.mock('@/lib/features', () => ({
  requireActiveSubscription: vi.fn(async () => undefined),
}))

import {
  type ErrorClass,
  formatErrorMessageForClass,
  mapStatusOrCodeToErrorClass,
} from '@/lib/error-taxonomy'
import { normalizeError } from '@/lib/errors'
import { withAuth } from '@/lib/with-auth'

describe('error taxonomy mapper', () => {
  it.each<[ErrorClass, 'read' | 'write', RegExp]>([
    ['READ_FAILED', 'read', /loading/i],
    ['SAVE_FAILED', 'write', /saving/i],
    ['AUTH_EXPIRED', 'read', /session has expired/i],
    ['OFFLINE', 'read', /offline/i],
    ['OFFLINE', 'write', /pending sync/i],
    ['SERVER_ERROR', 'read', /loading data/i],
    ['SERVER_ERROR', 'write', /saving changes/i],
    ['NOT_FOUND', 'read', /could not find/i],
  ])('maps %s (%s) to operation-appropriate copy', (errorClass, operation, pattern) => {
    const msg = formatErrorMessageForClass(errorClass, { operation, reference: 'WR-ABCD23' })
    expect(msg).toMatch(pattern)
    if (operation === 'read') {
      expect(msg.toLowerCase()).not.toContain('saving')
    }
  })

  it('classifies HTTP 401/404/500 and offline states accurately', () => {
    expect(mapStatusOrCodeToErrorClass({ status: 401, operation: 'read' }).errorClass).toBe(
      'AUTH_EXPIRED'
    )
    expect(mapStatusOrCodeToErrorClass({ status: 404, operation: 'read' }).errorClass).toBe(
      'NOT_FOUND'
    )
    const serverRead = mapStatusOrCodeToErrorClass({
      status: 500,
      operation: 'read',
      reference: 'WR-9Z2K4M',
    })
    expect(serverRead.errorClass).toBe('READ_FAILED')
    expect(serverRead.message).toContain('WR-9Z2K4M')
    expect(serverRead.message.toLowerCase()).not.toContain('saving')

    const offlineWrite = mapStatusOrCodeToErrorClass({ online: false, operation: 'write' })
    expect(offlineWrite.errorClass).toBe('OFFLINE')
    expect(offlineWrite.retryable).toBe(true)
  })

  it('reuses incoming WR-XXXXXX correlation ID on Prisma P2022 drift errors', () => {
    const p2022 = Object.assign(new Error('column does not exist'), {
      name: 'PrismaClientKnownRequestError',
      code: 'P2022',
    })
    const normalized = normalizeError(p2022, { operation: 'read', requestId: 'WR-ARQ3KZ' })
    expect(normalized.errorClass).toBe('READ_FAILED')
    expect(normalized.reference).toBe('WR-ARQ3KZ')
    expect(normalized.message).toContain('loading')
    expect(normalized.message).not.toContain('saving')
    expect(normalized.message).toContain('Quote WR-ARQ3KZ')
  })

  it('treats explicit readOnly: true as READ_FAILED even when callback name is anonymous/minified', async () => {
    const p2022 = Object.assign(new Error('missing column'), {
      name: 'PrismaClientKnownRequestError',
      code: 'P2022',
    })
    const anonymousMinifiedWrapper = () =>
      withAuth(
        async () => {
          throw p2022
        },
        { readOnly: true }
      )

    const res = await anonymousMinifiedWrapper()
    expect(res.success).toBe(false)
    expect(res.errorClass).toBe('READ_FAILED')
    expect(res.reference).toBe('WR-K7M4PX')
    expect(res.error).toContain('loading')
    expect(res.error?.toLowerCase()).not.toContain('saving')
  })
})
