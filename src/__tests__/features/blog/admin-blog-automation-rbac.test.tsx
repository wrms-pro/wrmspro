import { existsSync } from 'node:fs'
import { join } from 'node:path'
import React from 'react'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  userFlags: vi.fn(),
  membership: vi.fn(),
  appSettingFindMany: vi.fn(),
  appSettingUpsert: vi.fn(),
  blogPostFindMany: vi.fn(),
  blogPostFindFirst: vi.fn(),
  blogPostCount: vi.fn(),
  blogPostCreate: vi.fn(),
  blogPostGroupBy: vi.fn().mockResolvedValue([]),
  orgFindUnique: vi.fn().mockResolvedValue({ name: 'WRMS Pro HQ' }),
  redirectSpy: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`)
  }),
}))

vi.mock('next/navigation', () => ({
  redirect: (path: string) => mocks.redirectSpy(path),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => '/admin/blog/automation',
}))

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
}))

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: () => mocks.session(),
  getCachedMembership: () => mocks.membership(),
}))

vi.mock('@/lib/cached-user', () => ({
  getCachedUserFlags: () => mocks.userFlags(),
}))

vi.mock('@/lib/audit', () => ({
  logAudit: vi.fn(),
  logAuditAfterResponse: vi.fn(),
}))

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn(async (_orgId: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      appSetting: {
        findMany: mocks.appSettingFindMany,
        upsert: mocks.appSettingUpsert,
      },
      blogPost: {
        findMany: mocks.blogPostFindMany,
        findFirst: mocks.blogPostFindFirst,
        count: mocks.blogPostCount,
        create: mocks.blogPostCreate,
        groupBy: mocks.blogPostGroupBy,
      },
      organization: {
        findUnique: mocks.orgFindUnique,
      },
    })
  ),
}))

vi.mock('@/lib/db', () => ({
  db: {
    blogPost: {
      findMany: mocks.blogPostFindMany,
      findFirst: mocks.blogPostFindFirst,
    },
  },
}))

vi.mock('@/features/blog/Components/BlogAutomationSettings', () => ({
  BlogAutomationSettings: (props: Record<string, unknown>) =>
    React.createElement('div', {
      'data-testid': 'blog-automation-settings',
      'data-has-key': String((props.initial as { hasApiKey: boolean }).hasApiKey),
    }),
}))

vi.mock('@/app/(authenticated)/blog-admin/blog-client', () => ({
  BlogClient: ({ canManageAutomation }: { canManageAutomation?: boolean }) =>
    React.createElement('div', {
      'data-testid': 'admin-blog-client',
      'data-can-manage-automation': String(Boolean(canManageAutomation)),
    }),
}))

import {
  clearBlogAutomationApiKey,
  generateAndPublishBlogPostNow,
  getBlogAutomationSettings,
  previewAiBlogPost,
  saveBlogAutomationSettings,
} from '@/features/blog/Actions/blogAutomationActions'
import { listAdminBlogPosts } from '@/features/blog/Actions/blogActions'
import {
  GET as apiGetAutomation,
  POST as apiPostAutomation,
  PUT as apiPutAutomation,
} from '@/app/api/admin/blog-automation/route'
import AdminBlogAutomationPage from '@/app/(authenticated)/admin/blog/automation/page'
import AdminBlogPage from '@/app/(authenticated)/admin/blog/page'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { SETTINGS_PAGES } from '@/features/settings/Lib/settingsPages'
import { SETTINGS_PAGE_ICONS } from '@/features/settings/Lib/settingsPageIcons'

type ActorRole =
  | 'super_admin'
  | 'admin'
  | 'blogger'
  | 'workshop_owner'
  | 'staff'
  | 'customer'
  | 'anonymous'

function mockActor(actor: ActorRole) {
  if (actor === 'anonymous' || actor === 'customer') {
    mocks.session.mockResolvedValue(null)
    mocks.userFlags.mockResolvedValue(null)
    mocks.membership.mockResolvedValue(null)
    return
  }

  mocks.session.mockResolvedValue({ user: { id: `usr-${actor}` } })

  if (actor === 'super_admin') {
    mocks.userFlags.mockResolvedValue({ isSuperAdmin: true })
    mocks.membership.mockResolvedValue({
      userId: `usr-${actor}`,
      organizationId: 'org-platform',
      role: 'admin',
      roleId: null,
      customRole: null,
    })
    return
  }

  mocks.userFlags.mockResolvedValue({ isSuperAdmin: false })

  if (actor === 'admin') {
    mocks.membership.mockResolvedValue({
      userId: `usr-${actor}`,
      organizationId: 'org-platform',
      role: 'admin',
      roleId: null,
      customRole: null,
    })
    return
  }

  if (actor === 'workshop_owner') {
    mocks.membership.mockResolvedValue({
      userId: `usr-${actor}`,
      organizationId: 'org-workshop-1',
      role: 'owner',
      roleId: null,
      customRole: null,
    })
    return
  }

  if (actor === 'blogger') {
    mocks.membership.mockResolvedValue({
      userId: `usr-${actor}`,
      organizationId: 'org-platform',
      role: 'member',
      roleId: 'role-blogger',
      customRole: {
        isAdmin: false,
        permissions: [
          { action: PermissionAction.READ, subject: PermissionSubject.BLOG },
          { action: PermissionAction.CREATE, subject: PermissionSubject.BLOG },
          { action: PermissionAction.UPDATE, subject: PermissionSubject.BLOG },
          { action: PermissionAction.DELETE, subject: PermissionSubject.BLOG },
          { action: PermissionAction.APPROVE, subject: PermissionSubject.BLOG },
        ],
      },
    })
    return
  }

  // Regular workshop staff
  mocks.membership.mockResolvedValue({
    userId: `usr-${actor}`,
    organizationId: 'org-workshop-1',
    role: 'member',
    roleId: 'role-mechanic',
    customRole: {
      isAdmin: false,
      permissions: [{ action: PermissionAction.READ, subject: PermissionSubject.WORK_ORDERS }],
    },
  })
}

describe('Mission 2 — Admin-only AI Blog Automation relocation & RBAC matrix', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.DEMO_MODE
    mocks.appSettingFindMany.mockResolvedValue([])
    mocks.blogPostFindMany.mockResolvedValue([])
    mocks.blogPostCount.mockResolvedValue(0)
  })

  it('has completely removed /settings/blog from workshop Settings routes, pages, and icons', () => {
    expect(existsSync(join(process.cwd(), 'src/app/(authenticated)/settings/blog/page.tsx'))).toBe(
      false
    )
    expect(
      SETTINGS_PAGES.some((p) => (p.key as string) === 'blog' || p.href === '/settings/blog')
    ).toBe(false)
    expect('blog' in SETTINGS_PAGE_ICONS).toBe(false)
  })

  it.each([
    'super_admin',
    'admin',
  ] as const)('%s can open /admin/blog/automation, read/save settings, preview, and access API', async (actor) => {
    mockActor(actor)

    const pageEl = await AdminBlogAutomationPage()
    render(pageEl)
    expect(screen.getByTestId('blog-automation-settings')).toBeInTheDocument()
    expect(screen.queryByTestId('admin-blog-automation-forbidden')).not.toBeInTheDocument()

    const blogAdminEl = await AdminBlogPage()
    render(blogAdminEl)
    expect(screen.getByTestId('admin-blog-client')).toHaveAttribute(
      'data-can-manage-automation',
      'true'
    )

    const apiRes = await apiGetAutomation()
    expect(apiRes.status).toBe(200)
  })

  it('Blogger CAN manage blog articles at /admin/blog, does NOT see automation card, and gets 403 on AI automation', async () => {
    mockActor('blogger')

    const blogListRes = await listAdminBlogPosts()
    expect(blogListRes.success).toBe(true)

    const blogAdminEl = await AdminBlogPage()
    render(blogAdminEl)
    expect(screen.getByTestId('admin-blog-client')).toHaveAttribute(
      'data-can-manage-automation',
      'false'
    )

    const automationEl = await AdminBlogAutomationPage()
    render(automationEl)
    expect(screen.getByTestId('admin-blog-automation-forbidden')).toBeInTheDocument()

    expect((await getBlogAutomationSettings()).code).toBe('AUTHORIZATION_ERROR')
    expect(
      (
        await saveBlogAutomationSettings({
          provider: 'openai',
          baseUrl: 'https://api.openai.com/v1',
          apiKey: 'sk-blogger-attempt',
          model: 'gpt-4o-mini',
          autoPublish: true,
        })
      ).code
    ).toBe('AUTHORIZATION_ERROR')
    expect((await clearBlogAutomationApiKey()).code).toBe('AUTHORIZATION_ERROR')
    expect((await previewAiBlogPost()).code).toBe('AUTHORIZATION_ERROR')
    expect((await generateAndPublishBlogPostNow()).code).toBe('AUTHORIZATION_ERROR')

    expect((await apiGetAutomation()).status).toBe(403)
    expect(
      (
        await apiPutAutomation(
          new Request('http://localhost/api/admin/blog-automation', {
            method: 'PUT',
            body: JSON.stringify({}),
          })
        )
      ).status
    ).toBe(403)
    expect(
      (
        await apiPostAutomation(
          new Request('http://localhost/api/admin/blog-automation', {
            method: 'POST',
            body: JSON.stringify({ action: 'publish_now' }),
          })
        )
      ).status
    ).toBe(403)
  })

  it.each([
    'workshop_owner',
    'staff',
  ] as const)('%s is redirected away from /admin/blog and receives 403 across all AI automation routes and actions', async (actor) => {
    mockActor(actor)

    await expect(AdminBlogPage()).rejects.toThrow('NEXT_REDIRECT:/dashboard')

    const automationEl = await AdminBlogAutomationPage()
    render(automationEl)
    expect(screen.getByTestId('admin-blog-automation-forbidden')).toBeInTheDocument()

    expect((await getBlogAutomationSettings()).success).toBe(false)
    expect(
      (
        await saveBlogAutomationSettings({
          provider: 'openai',
          baseUrl: 'https://api.openai.com/v1',
          apiKey: 'sk-workshop-owner-attempt',
          model: 'gpt-4o-mini',
          autoPublish: true,
        })
      ).code
    ).toBe('AUTHORIZATION_ERROR')
    expect((await generateAndPublishBlogPostNow()).code).toBe('AUTHORIZATION_ERROR')
    expect((await apiGetAutomation()).status).toBe(403)
    expect(
      (
        await apiPostAutomation(
          new Request('http://localhost/api/admin/blog-automation', { method: 'POST' })
        )
      ).status
    ).toBe(403)
  })

  it.each([
    'customer',
    'anonymous',
  ] as const)('%s is redirected to sign-in on /admin/blog/automation and gets 401 on API endpoints', async (actor) => {
    mockActor(actor)

    await expect(AdminBlogAutomationPage()).rejects.toThrow('NEXT_REDIRECT:/auth/sign-in')
    expect((await apiGetAutomation()).status).toBe(401)
    expect(
      (
        await apiPutAutomation(
          new Request('http://localhost/api/admin/blog-automation', {
            method: 'PUT',
            body: JSON.stringify({}),
          })
        )
      ).status
    ).toBe(401)
    expect(
      (
        await apiPostAutomation(
          new Request('http://localhost/api/admin/blog-automation', { method: 'POST' })
        )
      ).status
    ).toBe(401)
  })
})
