import { describe, it, expect, vi, beforeEach } from 'vitest'
import { assignRoleByEmail } from '@/features/admin/Actions/assignRoleByEmail'
import { db } from '@/lib/db'
import { getCachedSession } from '@/lib/cached-session'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
}))

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn((_orgId: string, fn: (tx: any) => Promise<any>) => fn(db)),
}))

vi.mock('@/lib/db', () => ({
  db: {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    organizationMember: {
      findFirst: vi.fn(),
      upsert: vi.fn(),
    },
    role: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
  },
}))

describe('assignRoleByEmail', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('rejects unauthenticated requests', async () => {
    vi.mocked(getCachedSession).mockResolvedValue(null)
    const res = await assignRoleByEmail({
      email: 'target@example.com',
      role: 'admin',
    })
    expect(res.success).toBe(false)
    expect(res.error).toBe('Unauthorized')
  })

  it('rejects regular members without admin or super admin privileges', async () => {
    vi.mocked(getCachedSession).mockResolvedValue({
      user: { id: 'member-1' },
      session: { id: 's1' },
    } as any)
    vi.mocked(db.user.findUnique).mockResolvedValue({ id: 'member-1', isSuperAdmin: false } as any)
    vi.mocked(db.organizationMember.findFirst).mockResolvedValue({ role: 'member' } as any)

    const res = await assignRoleByEmail({
      email: 'target@example.com',
      role: 'admin',
    })
    expect(res.success).toBe(false)
    expect(res.error).toContain('Forbidden')
  })

  it('allows workshop Owner/Admin to assign admin role to a user by email', async () => {
    vi.mocked(getCachedSession).mockResolvedValue({
      user: { id: 'admin-1' },
      session: { id: 's1' },
    } as any)
    vi.mocked(db.user.findUnique)
      .mockResolvedValueOnce({ id: 'admin-1', isSuperAdmin: false } as any) // caller
      .mockResolvedValueOnce({ id: 'target-1', email: 'tech@wrmspro.example' } as any) // target
    vi.mocked(db.organizationMember.findFirst).mockResolvedValue({
      organizationId: 'org-123',
      role: 'owner',
    } as any)
    vi.mocked(db.organizationMember.upsert).mockResolvedValue({} as any)

    const res = await assignRoleByEmail({
      email: 'tech@wrmspro.example',
      role: 'admin',
    })
    expect(res.success).toBe(true)
    expect(res.message).toContain('tech@wrmspro.example assigned role "admin"')
    expect(db.organizationMember.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId_organizationId: {
            userId: 'target-1',
            organizationId: 'org-123',
          },
        },
      })
    )
  })

  it('allows Super Admin to promote a user to Super Admin', async () => {
    vi.mocked(getCachedSession).mockResolvedValue({
      user: { id: 'super-1' },
      session: { id: 's1' },
    } as any)
    vi.mocked(db.user.findUnique)
      .mockResolvedValueOnce({ id: 'super-1', isSuperAdmin: true } as any) // caller
      .mockResolvedValueOnce({ id: 'target-2', email: 'lead@wrmspro.com' } as any) // target
    vi.mocked(db.organizationMember.findFirst).mockResolvedValue(null)
    vi.mocked(db.user.update).mockResolvedValue({} as any)

    const res = await assignRoleByEmail({
      email: 'lead@wrmspro.com',
      role: 'super_admin',
    })
    expect(res.success).toBe(true)
    expect(res.message).toContain('promoted to Super Admin')
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: 'target-2' },
      data: { isSuperAdmin: true },
    })
  })

  it('allows assigning Blogger role and ensures Blogger role in organization', async () => {
    vi.mocked(getCachedSession).mockResolvedValue({
      user: { id: 'admin-1' },
      session: { id: 's1' },
    } as any)
    vi.mocked(db.user.findUnique)
      .mockResolvedValueOnce({ id: 'admin-1', isSuperAdmin: false } as any) // caller
      .mockResolvedValueOnce({ id: 'target-blogger', email: 'writer@wrmspro.example' } as any) // target
    vi.mocked(db.organizationMember.findFirst).mockResolvedValue({
      organizationId: 'org-123',
      role: 'owner',
    } as any)
    vi.mocked(db.role.findFirst).mockResolvedValue({
      id: 'role-blogger-1',
      name: 'Blogger',
    } as any)
    vi.mocked(db.organizationMember.upsert).mockResolvedValue({} as any)

    const res = await assignRoleByEmail({
      email: 'writer@wrmspro.example',
      role: 'blogger',
    })
    expect(res.success).toBe(true)
    expect(res.message).toContain('Blogger')
    expect(db.organizationMember.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { role: 'member', roleId: 'role-blogger-1' },
      })
    )
  })

  it('auto-creates user record when inviting a user that does not yet exist', async () => {
    vi.mocked(getCachedSession).mockResolvedValue({
      user: { id: 'admin-1' },
      session: { id: 's1' },
    } as any)
    vi.mocked(db.user.findUnique)
      .mockResolvedValueOnce({ id: 'admin-1', isSuperAdmin: false } as any) // caller
      .mockResolvedValueOnce(null) // target does not exist yet
    vi.mocked(db.user.create).mockResolvedValue({
      id: 'new-user-1',
      email: 'newtech@wrmspro.example',
      name: 'newtech',
    } as any)
    vi.mocked(db.organizationMember.findFirst).mockResolvedValue({
      organizationId: 'org-123',
      role: 'admin',
    } as any)
    vi.mocked(db.organizationMember.upsert).mockResolvedValue({} as any)

    const res = await assignRoleByEmail({
      email: 'newtech@wrmspro.example',
      role: 'admin',
    })
    expect(res.success).toBe(true)
    expect(db.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'newtech@wrmspro.example',
        }),
      })
    )
  })
})
