import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  withTenant: vi.fn(),
  memberFindFirst: vi.fn(),
  invitationFindFirst: vi.fn(),
  invitationUpdate: vi.fn(),
  memberCount: vi.fn(),
  getFeatures: vi.fn(),
  sendOrgMail: vi.fn(),
  revalidatePath: vi.fn(),
}))

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock('@/lib/with-auth', () => ({
  withAuth: async <T>(
    fn: (ctx: { userId: string; organizationId: string }) => Promise<T>
  ): Promise<{ success: boolean; data?: T; error?: string }> => {
    try {
      const data = await fn({ userId: 'user-owner', organizationId: 'org-1' })
      return { success: true, data }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Error' }
    }
  },
}))
vi.mock('@/lib/demo', () => ({ demoGuard: vi.fn() }))
vi.mock('@/lib/db', () => ({
  db: {
    organizationMember: {
      findFirst: mocks.memberFindFirst,
      count: mocks.memberCount,
    },
  },
}))
vi.mock('@/lib/tenant-db', () => ({
  withTenant: async <T>(orgId: string, fn: (tx: unknown) => Promise<T>) => {
    mocks.withTenant(orgId)
    return fn({
      teamInvitation: {
        findFirst: mocks.invitationFindFirst,
        update: mocks.invitationUpdate,
      },
    })
  },
}))
vi.mock('@/lib/features', () => ({ getFeatures: mocks.getFeatures }))
vi.mock('@/lib/app-url', () => ({ appUrl: (p: string) => `https://www.wrmspro.com.au${p}` }))
vi.mock('@/lib/email', () => ({
  getOrgFromAddress: async () => 'noreply@wrmspro.com.au',
  sendOrgMail: mocks.sendOrgMail,
}))
vi.mock('@/lib/email-layout', () => ({
  wrapEmail: (html: string) => html,
  emailButton: (label: string, url: string) => `<a href="${url}">${label}</a>`,
}))
vi.mock('@/features/email/Lib/emailTemplates', () => ({
  renderEmailTemplate: () => ({ subject: 'Team Invite', html: '<p>Join</p>' }),
}))
vi.mock('@/features/email/Lib/loadEmailTemplate', () => ({
  loadEmailTemplate: async () => ({}),
}))

import { resendInvitation } from '@/features/team/Actions/resendInvitation'
import { memberSeats, seatsFrom } from '@/features/team/Lib/memberSeats'

describe('team enrollment: resendInvitation & memberSeats', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.memberFindFirst.mockResolvedValue({ role: 'owner' })
    mocks.invitationFindFirst.mockResolvedValue({
      id: 'inv-1',
      email: 'tech@workshop.com.au',
      role: 'member',
      invitedById: 'user-owner',
      organization: { name: 'Sydney Auto Care' },
      customRole: { name: 'Senior Mechanic' },
    })
    mocks.invitationUpdate.mockResolvedValue({})
    mocks.sendOrgMail.mockResolvedValue({})
    mocks.getFeatures.mockResolvedValue({ maxUsers: 5 })
    mocks.memberCount.mockResolvedValue(3)
  })

  it('rotates invitation token, extends expiry, and sends email within withTenant', async () => {
    const res = await resendInvitation({ invitationId: 'inv-1' })
    expect(res.success).toBe(true)
    expect(res.data?.resent).toBe(true)
    expect(res.data?.emailSent).toBe(true)
    expect(mocks.withTenant).toHaveBeenCalledWith('org-1')
    expect(mocks.invitationUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'inv-1' },
        data: expect.objectContaining({ token: expect.any(String), expiresAt: expect.any(Date) }),
      })
    )
    expect(mocks.sendOrgMail).toHaveBeenCalledWith(
      'org-1',
      expect.objectContaining({ to: 'tech@workshop.com.au' })
    )
  })

  it('retains invitation and returns shareable inviteUrl when mail sending fails', async () => {
    mocks.sendOrgMail.mockRejectedValueOnce(new Error('Email sending is not configured'))
    const res = await resendInvitation({ invitationId: 'inv-1' })
    expect(res.success).toBe(true)
    expect(res.data?.emailSent).toBe(false)
    expect(res.data?.inviteUrl).toContain('https://www.wrmspro.com.au/auth/sign-up?invite=')
  })

  it('blocks plain members from resending team invitations', async () => {
    mocks.memberFindFirst.mockResolvedValueOnce({ role: 'member' })
    const res = await resendInvitation({ invitationId: 'inv-1' })
    expect(res.success).toBe(false)
    expect(res.error).toContain('Only owners and admins')
  })

  it('calculates remaining and full member seats cleanly', async () => {
    expect(seatsFrom(3, 5)).toEqual({ used: 3, limit: 5, full: false })
    expect(seatsFrom(5, 5)).toEqual({ used: 5, limit: 5, full: true })
    const liveSeats = await memberSeats('org-1')
    expect(liveSeats).toEqual({ used: 3, limit: 5, full: false })
  })
})
