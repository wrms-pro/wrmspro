/**
 * Files inherit the permission of the thing they belong to.
 *
 * Belonging to the organisation used to be the only check on this route, so any
 * member could fetch any file in it: a mechanic with no quotes permission could
 * open a quote attachment, and someone with no customer access could open a
 * customer document, given the URL.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/get-auth-context', () => ({ getAuthContext: vi.fn() }))
vi.mock('@/lib/cached-session', () => ({ getCachedMembership: vi.fn() }))
vi.mock('@/lib/storage', () => ({
  getStorage: () => ({
    get: vi.fn().mockResolvedValue({ bytes: new Uint8Array([1, 2, 3]), size: 3 }),
    // The route streams rather than buffering; these tests are about who is
    // allowed through, and a three-byte stream is enough to answer that.
    getStream: vi.fn().mockImplementation(async () => ({
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1, 2, 3]))
          controller.close()
        },
      }),
      start: 0,
      end: 2,
      totalSize: 3,
    })),
    stat: vi.fn().mockResolvedValue({ size: 3, modifiedAt: new Date() }),
  }),
}))

import { getCachedMembership } from '@/lib/cached-session'
import { getAuthContext } from '@/lib/get-auth-context'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { GET } from '@/app/api/protected/files/[...path]/route'

const ORG = 'org-1'

function request(category: string, headers: Record<string, string> = {}) {
  // A real Request, because the route reads `Range` off it now. `{}` worked
  // while the request was unused, and the day it stopped being unused every
  // test here failed on `headers.get` rather than on anything it asserts.
  return GET(
    new Request(`https://shop.test/api/protected/files/${ORG}/${category}/a1b2c3.png`, {
      headers,
    }) as never,
    {
      params: Promise.resolve({ path: [ORG, category, 'a1b2c3.png'] }),
    }
  )
}

function signedInAs(options: { isSuperAdmin?: boolean } = {}) {
  vi.mocked(getAuthContext).mockResolvedValue({
    userId: 'user-1',
    organizationId: ORG,
    role: 'member',
    isSuperAdmin: options.isSuperAdmin ?? false,
    isAdmin: false,
  })
}

/** A member holding exactly the listed permissions and nothing else. */
function withPermissions(permissions: { action: string; subject: string }[]) {
  vi.mocked(getCachedMembership).mockResolvedValue({
    organizationId: ORG,
    role: 'member',
    roleId: 'role-1',
    customRole: { isAdmin: false, permissions },
  } as never)
}

beforeEach(() => {
  vi.clearAllMocks()
  signedInAs()
})

describe('file access', () => {
  it('rejects a request from outside the organisation', async () => {
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: 'user-1',
      organizationId: 'org-OTHER',
      role: 'member',
      isSuperAdmin: false,
      isAdmin: false,
    })
    expect((await request('vehicles')).status).toBe(403)
  })

  it('rejects an unauthenticated request', async () => {
    vi.mocked(getAuthContext).mockResolvedValue(null)
    expect((await request('vehicles')).status).toBe(401)
  })

  it('rejects an unknown category', async () => {
    withPermissions([])
    expect((await request('etc-passwd')).status).toBe(400)
  })

  describe('permission is required per category', () => {
    it('refuses a quote attachment to someone without quotes access', async () => {
      // The case that motivated this: a mechanic, in the right organisation,
      // holding a URL.
      withPermissions([{ action: PermissionAction.READ, subject: PermissionSubject.WORK_ORDERS }])
      expect((await request('quotes')).status).toBe(403)
    })

    it('allows it once they hold quotes access', async () => {
      withPermissions([{ action: PermissionAction.READ, subject: PermissionSubject.QUOTES }])
      expect((await request('quotes')).status).toBe(200)
    })

    it.each([
      ['vehicles', PermissionSubject.VEHICLES],
      ['services', PermissionSubject.SERVICES],
      ['quotes', PermissionSubject.QUOTES],
      ['inventory', PermissionSubject.INVENTORY],
      ['tire-hotel', PermissionSubject.TIRE_HOTEL],
    ])('gates %s behind its own permission', async (category, subject) => {
      withPermissions([])
      expect((await request(category)).status).toBe(403)

      withPermissions([{ action: PermissionAction.READ, subject }])
      expect((await request(category)).status).toBe(200)
    })

    it('does not let one category unlock another', async () => {
      withPermissions([{ action: PermissionAction.READ, subject: PermissionSubject.VEHICLES }])
      expect((await request('vehicles')).status).toBe(200)
      expect((await request('inventory')).status).toBe(403)
    })
  })

  describe('branding is deliberately not gated', () => {
    // The customer portal renders a workshop's logo and background to people
    // who are not signed in at all. Requiring a staff permission here would
    // break the portal for everyone.
    it.each([
      'logos',
      'portal',
    ])('serves %s to any member of the organisation', async (category) => {
      withPermissions([])
      expect((await request(category)).status).toBe(200)
    })
  })

  it('lets a super admin through', async () => {
    signedInAs({ isSuperAdmin: true })
    withPermissions([])
    expect((await request('quotes')).status).toBe(200)
  })

  it('refuses a member with no role, per the documented default', async () => {
    // UNASSIGNED_MEMBER_ACCESS is now "none". This asserts the file route
    // inherits that decision rather than inventing its own, so both moved
    // together when it was tightened.
    vi.mocked(getCachedMembership).mockResolvedValue({
      organizationId: ORG,
      role: 'member',
      roleId: null,
      customRole: null,
    } as never)
    expect((await request('quotes')).status).toBe(403)
  })
})
