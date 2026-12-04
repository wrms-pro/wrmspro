import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GET as demoGet, POST as demoPost } from '@/app/api/demo/login/route'
import { GET as demoRouteGet } from '@/app/demo/route'
import { GET as demoDeepLinkGet } from '@/app/demo/[...path]/route'

vi.mock('@/lib/ensure-demo-user', () => ({
  ensureDemoUser: vi.fn().mockResolvedValue({
    userId: 'demo-user-123',
    organizationId: 'demo-org-123',
  }),
}))

vi.mock('@/lib/auth', () => ({
  auth: {
    api: {
      signInEmail: vi.fn().mockResolvedValue({
        headers: new Headers({
          'set-cookie': 'better-auth.session_token=demo_token_xyz; Path=/; HttpOnly',
        }),
      }),
    },
  },
}))

describe('Demo bypass authentication (currently hidden)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('GET /api/demo/login redirects to /auth/sign-in when public demo routes are hidden', async () => {
    const req = new Request('https://wrmspro.com.au/api/demo/login', {
      method: 'GET',
    })

    const res = await demoGet(req)
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('https://wrmspro.com.au/auth/sign-in')
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('POST /api/demo/login returns 404 when public demo routes are hidden', async () => {
    const req = new Request('https://wrmspro.com.au/api/demo/login', {
      method: 'POST',
    })

    const res = await demoPost(req)
    expect(res.status).toBe(404)
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('GET /demo redirects to /auth/sign-in when public demo routes are hidden', async () => {
    const req = new Request('https://wrmspro.com.au/demo', {
      method: 'GET',
    })

    const res = await demoRouteGet(req)
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('https://wrmspro.com.au/auth/sign-in')
  })

  it('GET /demo?redirect=/invoices redirects to /auth/sign-in when public demo routes are hidden', async () => {
    const req = new Request('https://wrmspro.com.au/demo?redirect=/invoices', {
      method: 'GET',
    })

    const res = await demoRouteGet(req)
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('https://wrmspro.com.au/auth/sign-in')
  })

  it('GET /demo/[...path] redirects to /auth/sign-in when public demo routes are hidden', async () => {
    const req = new Request('https://wrmspro.com.au/demo/work-orders', {
      method: 'GET',
    })

    const res = await demoDeepLinkGet(req, {
      params: Promise.resolve({ path: ['work-orders'] }),
    })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('https://wrmspro.com.au/auth/sign-in')
  })
})
