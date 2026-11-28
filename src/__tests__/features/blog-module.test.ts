import { describe, it, expect, vi } from 'vitest'
import { sanitizeHtml } from '@/features/blog/Lib/sanitizeHtml'
import {
  PermissionAction,
  PermissionSubject,
  resolveAuthorization,
  isBloggerRole,
  type MembershipForAuthorization,
} from '@/lib/permissions'
import { getPosts, getPost } from '@/lib/blog'
import { getCachedSession, getCachedMembership } from '@/lib/cached-session'
import { GET as getWorkOrders } from '@/app/api/work-orders/route'

vi.mock('@/lib/cached-session', () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}))

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn(async (_orgId, work) =>
    work({
      serviceRecord: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    })
  ),
}))

describe('Phase 7: Blog Module & Role-Based Access Isolation', () => {
  describe('Server-side HTML Sanitizer (XSS Prevention)', () => {
    it('strips dangerous <script> tags completely', () => {
      const malicious = '<p>Normal text</p><script>alert("pwned")</script><div>More text</div>'
      const clean = sanitizeHtml(malicious)
      expect(clean).not.toContain('<script>')
      expect(clean).not.toContain('alert')
      expect(clean).toContain('<p>Normal text</p>')
      expect(clean).toContain('<div>More text</div>')
    })

    it('strips inline on* event handlers', () => {
      const malicious = '<img src="valid.png" onerror="alert(1)" onload="evil()" />'
      const clean = sanitizeHtml(malicious)
      expect(clean).not.toContain('onerror')
      expect(clean).not.toContain('onload')
      expect(clean).toContain('src="valid.png"')
    })

    it('strips javascript: and vbscript: URIs from href attributes', () => {
      const malicious =
        '<a href="javascript:alert(1)">Click me</a><a href="https://wrmspro.com.au">Safe</a>'
      const clean = sanitizeHtml(malicious)
      expect(clean).not.toContain('javascript:')
      expect(clean).toContain('href="https://wrmspro.com.au"')
      expect(clean).toContain('Click me')
    })

    it('retains approved formatting tags: h1-h3, p, lists, blockquote, strong, em', () => {
      const richContent = `
        <h1>Logbook Servicing</h1>
        <h2>ACL Warranties</h2>
        <p>Ensure <strong>proper</strong> <em>maintenance</em>.</p>
        <ul>
          <li>Brake pads</li>
          <li>Fluids</li>
        </ul>
        <blockquote>Statutory consumer guarantees apply in Australia.</blockquote>
      `
      const clean = sanitizeHtml(richContent)
      expect(clean).toContain('<h1>Logbook Servicing</h1>')
      expect(clean).toContain('<h2>ACL Warranties</h2>')
      expect(clean).toContain('<strong>proper</strong>')
      expect(clean).toContain('<em>maintenance</em>')
      expect(clean).toContain('<ul>')
      expect(clean).toContain('<li>Brake pads</li>')
      expect(clean).toContain(
        '<blockquote>Statutory consumer guarantees apply in Australia.</blockquote>'
      )
    })

    it('strips iframes, objects, and embed elements', () => {
      const malicious =
        '<iframe src="https://evil.com"></iframe><embed src="malware.swf" /><p>Safe</p>'
      const clean = sanitizeHtml(malicious)
      expect(clean).not.toContain('<iframe')
      expect(clean).not.toContain('<embed')
      expect(clean).toContain('<p>Safe</p>')
    })
  })

  describe('Blogger Role Isolation & Access Control Boundary', () => {
    const bloggerMembership: MembershipForAuthorization = {
      role: 'member',
      roleId: 'role_blogger_123',
      customRole: {
        isAdmin: false,
        permissions: [
          { action: PermissionAction.READ, subject: PermissionSubject.BLOG },
          { action: PermissionAction.CREATE, subject: PermissionSubject.BLOG },
          { action: PermissionAction.UPDATE, subject: PermissionSubject.BLOG },
          { action: PermissionAction.APPROVE, subject: PermissionSubject.BLOG },
        ],
      },
    }

    const mechanicMembership: MembershipForAuthorization = {
      role: 'member',
      roleId: 'role_mechanic_456',
      customRole: {
        isAdmin: false,
        permissions: [
          { action: PermissionAction.READ, subject: PermissionSubject.WORK_ORDERS },
          { action: PermissionAction.UPDATE, subject: PermissionSubject.WORK_ORDERS },
          { action: PermissionAction.READ, subject: PermissionSubject.VEHICLES },
        ],
      },
    }

    const adminMembership: MembershipForAuthorization = {
      role: 'admin',
      roleId: null,
      customRole: null,
    }

    it('correctly identifies a dedicated Blogger staff role', () => {
      expect(isBloggerRole(bloggerMembership)).toBe(true)
      expect(isBloggerRole(mechanicMembership)).toBe(false)
      expect(isBloggerRole(adminMembership)).toBe(false)
      expect(isBloggerRole(null)).toBe(false)
    })

    it('grants Blogger access to Blog actions', () => {
      const canViewBlog = resolveAuthorization(bloggerMembership, [
        { action: PermissionAction.READ, subject: PermissionSubject.BLOG },
      ])
      const canEditBlog = resolveAuthorization(bloggerMembership, [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.BLOG },
      ])
      const canPublishBlog = resolveAuthorization(bloggerMembership, [
        { action: PermissionAction.APPROVE, subject: PermissionSubject.BLOG },
      ])

      expect(canViewBlog.allowed).toBe(true)
      expect(canEditBlog.allowed).toBe(true)
      expect(canPublishBlog.allowed).toBe(true)
    })

    it('strictly blocks Blogger from Work Orders (returns 403 / denied_by_role)', () => {
      const result = resolveAuthorization(bloggerMembership, [
        { action: PermissionAction.READ, subject: PermissionSubject.WORK_ORDERS },
      ])
      expect(result.allowed).toBe(false)
      expect(result.reason).toBe('denied_by_role')
    })

    it('strictly blocks Blogger from Invoicing and Financial Billing', () => {
      const canBill = resolveAuthorization(bloggerMembership, [
        { action: PermissionAction.READ, subject: PermissionSubject.BILLING },
      ])
      const canInvoice = resolveAuthorization(bloggerMembership, [
        { action: PermissionAction.READ, subject: PermissionSubject.INVOICES },
      ])
      expect(canBill.allowed).toBe(false)
      expect(canInvoice.allowed).toBe(false)
    })

    it('strictly blocks Blogger from Customers and Vehicle Records', () => {
      const canCustomers = resolveAuthorization(bloggerMembership, [
        { action: PermissionAction.READ, subject: PermissionSubject.CUSTOMERS },
      ])
      const canVehicles = resolveAuthorization(bloggerMembership, [
        { action: PermissionAction.READ, subject: PermissionSubject.VEHICLES },
      ])
      expect(canCustomers.allowed).toBe(false)
      expect(canVehicles.allowed).toBe(false)
    })

    it('strictly blocks Blogger from Workshop Settings', () => {
      const canSettings = resolveAuthorization(bloggerMembership, [
        { action: PermissionAction.READ, subject: PermissionSubject.SETTINGS },
      ])
      expect(canSettings.allowed).toBe(false)
    })
  })

  describe('Public Blog & Content Retrieval', () => {
    it('retrieves published posts with slug, title, and formatted metadata', async () => {
      const posts = await getPosts()
      expect(Array.isArray(posts)).toBe(true)

      // Ensure every returned post has required fields
      for (const p of posts) {
        expect(p.slug).toBeDefined()
        expect(p.title).toBeDefined()
        expect(p.publishedAt).toBeDefined()
        expect(p.readingMinutes).toBeGreaterThanOrEqual(1)
        expect(p.draft).toBe(false)
      }
    })

    it('returns null for nonexistent post slug', async () => {
      const post = await getPost('non-existent-random-slug-99999')
      expect(post).toBeNull()
    })
  })

  describe('Blogger API Access Boundary (/api/work-orders)', () => {
    it('strictly returns HTTP 403 when a Blogger attempts to access /api/work-orders', async () => {
      // Mock session and membership for a dedicated Blogger
      vi.mocked(getCachedSession).mockResolvedValue({
        user: { id: 'usr_blogger_999', isSuperAdmin: false },
      } as never)

      vi.mocked(getCachedMembership).mockResolvedValue({
        organizationId: 'org_test_123',
        role: 'member',
        roleId: 'role_blogger_999',
        customRole: {
          isAdmin: false,
          permissions: [
            { action: PermissionAction.READ, subject: PermissionSubject.BLOG },
            { action: PermissionAction.UPDATE, subject: PermissionSubject.BLOG },
            { action: PermissionAction.APPROVE, subject: PermissionSubject.BLOG },
          ],
        },
      } as never)

      const response = await getWorkOrders()
      expect(response.status).toBe(403)
      const data = await response.json()
      expect(data.error).toContain('Forbidden: Blogger role is strictly isolated from work orders')
    })
  })
})
