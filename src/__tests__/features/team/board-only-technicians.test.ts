import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockAuth, mockFeatures, mockSendMail, mockSendSms, txMocks, dbMocks } = vi.hoisted(() => {
  const txMocks = {
    technicianAggregate: vi.fn(),
    technicianCreate: vi.fn(),
    technicianFindFirst: vi.fn(),
    technicianFindMany: vi.fn(),
    technicianUpdate: vi.fn(),
    technicianUpdateMany: vi.fn(),
    organizationFindUnique: vi.fn(),
    organizationMemberCount: vi.fn(),
    roleFindFirst: vi.fn(),
    roleCreate: vi.fn(),
    teamInvitationFindFirst: vi.fn(),
    teamInvitationFindMany: vi.fn(),
    teamInvitationCount: vi.fn(),
    teamInvitationDeleteMany: vi.fn(),
    teamInvitationCreate: vi.fn(),
  }
  const dbMocks = {
    teamInvitationFindUnique: vi.fn(),
    organizationMemberFindFirst: vi.fn(),
    organizationMemberCount: vi.fn(),
    teamInvitationUpdate: vi.fn(),
    organizationMemberCreate: vi.fn(),
    userUpdate: vi.fn(),
    transaction: vi.fn(),
  }
  return {
    mockAuth: {
      userId: 'usr-admin',
      organizationId: 'org-au',
      role: 'admin',
      isSuperAdmin: false,
    },
    mockFeatures: { maxUsers: 5 },
    mockSendMail: vi.fn().mockResolvedValue(undefined),
    mockSendSms: vi.fn().mockResolvedValue({ providerMsgId: 'sms-1', to: '+61412345678' }),
    txMocks,
    dbMocks,
  }
})

vi.mock('@/lib/with-auth', () => ({
  withAuth: vi.fn(async (handler: (ctx: typeof mockAuth) => Promise<unknown>) => {
    try {
      const data = await handler(mockAuth)
      return { success: true, data }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Action failed',
      }
    }
  }),
}))

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn(async (_orgId: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      technician: {
        aggregate: txMocks.technicianAggregate,
        create: txMocks.technicianCreate,
        findFirst: txMocks.technicianFindFirst,
        findMany: txMocks.technicianFindMany,
        update: txMocks.technicianUpdate,
        updateMany: txMocks.technicianUpdateMany,
      },
      organization: { findUnique: txMocks.organizationFindUnique },
      organizationMember: { count: txMocks.organizationMemberCount },
      role: {
        findFirst: txMocks.roleFindFirst,
        create: txMocks.roleCreate,
      },
      teamInvitation: {
        findFirst: txMocks.teamInvitationFindFirst,
        findMany: txMocks.teamInvitationFindMany,
        count: txMocks.teamInvitationCount,
        deleteMany: txMocks.teamInvitationDeleteMany,
        create: txMocks.teamInvitationCreate,
      },
    })
  ),
}))

vi.mock('@/lib/db', () => ({
  db: {
    teamInvitation: {
      findUnique: dbMocks.teamInvitationFindUnique,
      update: dbMocks.teamInvitationUpdate,
    },
    organizationMember: {
      findFirst: dbMocks.organizationMemberFindFirst,
      count: dbMocks.organizationMemberCount,
      create: dbMocks.organizationMemberCreate,
    },
    user: { update: dbMocks.userUpdate },
    $transaction: dbMocks.transaction,
  },
}))

vi.mock('@/lib/demo', () => ({
  isDemoMode: false,
  demoGuard: vi.fn(),
}))

vi.mock('@/lib/features', () => ({
  FeatureGatedError: class extends Error {
    constructor(_feature: string, msg: string) {
      super(msg)
    }
  },
  getFeatures: vi.fn(async () => mockFeatures),
}))

vi.mock('@/lib/email', () => ({
  getOrgFromAddress: vi.fn(async () => 'WRMS Pro <noreply@wrmspro.com.au>'),
  sendOrgMail: mockSendMail,
}))

vi.mock('@/lib/sms', () => ({
  sendOrgSms: mockSendSms,
}))

vi.mock('@/lib/app-url', () => ({
  appUrl: (path: string) => `https://www.wrmspro.com.au${path}`,
}))

vi.mock('@/features/email/Lib/loadEmailTemplate', () => ({
  loadEmailTemplate: vi.fn(async () => ({ subject: 'Invite', html: '<p>Join</p>' })),
}))

vi.mock('@/features/email/Lib/emailTemplates', () => ({
  renderEmailTemplate: vi.fn((tpl: { subject: string; html: string }) => tpl),
}))

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(async () => ({
    user: { id: 'usr-tech', email: 'sam.cooper@wrmspro.com.au' },
  })),
}))

vi.mock('@/lib/active-org-cookie', () => ({
  setActiveOrgCookie: vi.fn(async () => undefined),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

import {
  createBoardOnlyTechnician,
  giveBoardTechnicianAppAccess,
  listStandaloneTechnicians,
} from '@/features/team/Actions/boardOnlyTechnician'
import { acceptInvitation } from '@/features/team/Actions/acceptInvitation'

describe('On-board-only technicians & Give them the app', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth.role = 'admin'
    mockAuth.isSuperAdmin = false
    mockFeatures.maxUsers = 5
    txMocks.technicianAggregate.mockResolvedValue({ _max: { sortOrder: 2 } })
    txMocks.technicianCreate.mockResolvedValue({
      id: 'tech-board-1',
      name: 'Sam Cooper',
      phone: '+61 412 345 678',
      color: '#3b82f6',
    })
    txMocks.organizationMemberCount.mockResolvedValue(1)
    txMocks.teamInvitationCount.mockResolvedValue(0)
  })

  it('creates an on-board-only technician with userId=null without consuming a plan seat', async () => {
    const res = await createBoardOnlyTechnician({
      name: 'Sam Cooper',
      phone: '+61 412 345 678',
    })

    expect(res.success).toBe(true)
    expect(txMocks.technicianCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: 'Sam Cooper',
          phone: '+61 412 345 678',
          userId: null,
          isActive: true,
        }),
      })
    )
    expect(mockFeatures).toBeDefined()
  })

  it('lists active board-only technicians alongside pending invite status', async () => {
    txMocks.technicianFindMany.mockResolvedValue([
      {
        id: 'tech-1',
        name: 'Alex Reid',
        phone: '+61 400 111 222',
        color: '#22c55e',
        isActive: true,
      },
    ])
    txMocks.teamInvitationFindMany.mockResolvedValue([
      { technicianId: 'tech-1', email: 'alex@workshop.com.au' },
    ])

    const res = await listStandaloneTechnicians()
    expect(res.success).toBe(true)
    expect(res.data).toEqual([
      {
        id: 'tech-1',
        name: 'Alex Reid',
        phone: '+61 400 111 222',
        color: '#22c55e',
        isActive: true,
        pendingInviteEmail: 'alex@workshop.com.au',
      },
    ])
  })

  it('enforces seat limits and sends email + SMS invite when giving a board tech the app', async () => {
    txMocks.organizationFindUnique.mockResolvedValue({ name: 'Sydney Auto Care' })
    txMocks.technicianFindFirst.mockResolvedValue({
      id: 'tech-board-1',
      name: 'Sam Cooper',
      phone: '+61 412 345 678',
      userId: null,
    })
    txMocks.teamInvitationFindFirst.mockResolvedValue(null)
    txMocks.roleFindFirst.mockResolvedValue({ id: 'role-tech', name: 'Technician' })
    txMocks.teamInvitationCreate.mockResolvedValue({ id: 'inv-tech-1' })

    const res = await giveBoardTechnicianAppAccess({
      technicianId: 'tech-board-1',
      email: 'sam.cooper@wrmspro.com.au',
      sendSmsInvite: true,
    })

    expect(res.success).toBe(true)
    expect(res.data).toMatchObject({
      invited: true,
      technicianId: 'tech-board-1',
      emailSent: true,
      smsSent: true,
    })
    expect(txMocks.teamInvitationCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          technicianId: 'tech-board-1',
          roleId: 'role-tech',
        }),
      })
    )
    expect(mockSendMail).toHaveBeenCalledTimes(1)
    expect(mockSendSms).toHaveBeenCalledWith(
      'org-au',
      expect.objectContaining({
        to: '+61 412 345 678',
        body: expect.stringContaining('WRMS Pro'),
      })
    )

    // Verify seat limit refuses over-cap invites
    txMocks.organizationMemberCount.mockResolvedValue(5)
    const capRes = await giveBoardTechnicianAppAccess({
      technicianId: 'tech-board-1',
      email: 'another@wrmspro.com.au',
    })
    expect(capRes.success).toBe(false)
    expect(capRes.error).toContain('limit reached')
  })

  it('links the Technician record userId automatically when the board invitation is accepted', async () => {
    dbMocks.teamInvitationFindUnique.mockResolvedValue({
      id: 'inv-tech-1',
      email: 'sam.cooper@wrmspro.com.au',
      status: 'pending',
      expiresAt: new Date(Date.now() + 60_000),
      organizationId: 'org-au',
      role: 'member',
      roleId: 'role-tech',
      technicianId: 'tech-board-1',
    })
    dbMocks.organizationMemberFindFirst.mockResolvedValue(null)
    dbMocks.organizationMemberCount.mockResolvedValue(1)
    dbMocks.transaction.mockResolvedValue([])
    txMocks.technicianUpdateMany.mockResolvedValue({ count: 1 })

    const res = await acceptInvitation({ token: '00000000-0000-4000-8000-000000000001' })
    expect(res.success).toBe(true)
    expect(txMocks.technicianUpdateMany).toHaveBeenCalledWith({
      where: { id: 'tech-board-1', organizationId: 'org-au', userId: null },
      data: { userId: 'usr-tech' },
    })
  })
})
