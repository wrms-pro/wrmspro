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

describe('Demo bypass authentication', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('GET /api/demo/login logs in demo tenant and redirects to /dashboard with session cookie', async () => {
    const req = new Request('https://wrmspro.com.au/api/demo/login', {
      method: 'GET',
    })

    const res = await demoGet(req)
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('https://wrmspro.com.au/dashboard')
    const cookie = res.headers.get('set-cookie')
    expect(cookie).toContain('better-auth.session_token=demo_token_xyz')
  })

  it('POST /api/demo/login logs in demo tenant and redirects to /dashboard with session cookie', async () => {
    const req = new Request('https://wrmspro.com.au/api/demo/login', {
      method: 'POST',
    })

    const res = await demoPost(req)
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('https://wrmspro.com.au/dashboard')
    const cookie = res.headers.get('set-cookie')
    expect(cookie).toContain('better-auth.session_token=demo_token_xyz')
  })

  it('GET /demo redirects to /api/demo/login', async () => {
    const req = new Request('https://wrmspro.com.au/demo', {
      method: 'GET',
    })

    const res = await demoRouteGet(req)
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('https://wrmspro.com.au/api/demo/login')
  })

  it('GET /demo?redirect=/invoices forwards target redirect to /api/demo/login', async () => {
    const req = new Request('https://wrmspro.com.au/demo?redirect=/invoices', {
      method: 'GET',
    })

    const res = await demoRouteGet(req)
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(
      'https://wrmspro.com.au/api/demo/login?redirect=%2Finvoices'
    )
  })

  it('GET /demo/[...path] redirects deep links to /api/demo/login?redirect=/<path>', async () => {
    const req = new Request('https://wrmspro.com.au/demo/work-orders', {
      method: 'GET',
    })

    const res = await demoDeepLinkGet(req, {
      params: Promise.resolve({ path: ['work-orders'] }),
    })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(
      'https://wrmspro.com.au/api/demo/login?redirect=%2Fwork-orders'
    )
  })

  it('GET /api/demo/login?redirect=/tire-hotel lands directly on deep link with cookies', async () => {
    const req = new Request('https://wrmspro.com.au/api/demo/login?redirect=/tire-hotel', {
      method: 'GET',
    })

    const res = await demoGet(req)
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('https://wrmspro.com.au/tire-hotel')
    const cookie = res.headers.get('set-cookie')
    expect(cookie).toContain('better-auth.session_token=demo_token_xyz')
    expect(cookie).toContain('wrms_demo_active=true')
  })
})
