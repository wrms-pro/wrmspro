import { describe, expect, it, vi, beforeEach } from 'vitest'
import { POST } from '@/app/api/protected/upload/logo/route'
import { getAuthContext } from '@/lib/get-auth-context'

vi.mock('@/lib/get-auth-context', () => ({
  getAuthContext: vi.fn(),
}))

const mockPut = vi.fn().mockResolvedValue(undefined)
vi.mock('@/lib/storage', () => ({
  getStorage: () => ({
    put: mockPut,
  }),
  storageUrl: (key: { organizationId: string; category: string; filename: string }) =>
    `/api/public/logo/${key.organizationId}?v=${key.filename}`,
  deleteStoredFile: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn().mockImplementation(async (orgId, fn) => {
    return fn({
      appSetting: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    })
  }),
}))

function createMockFile(bytes: Uint8Array, name: string, type: string) {
  return {
    name,
    type,
    size: bytes.byteLength,
    arrayBuffer: async () =>
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  } as unknown as File
}

function createMockRequest(file: File | null): Request {
  const map = new Map<string, unknown>()
  if (file) map.set('file', file)
  return {
    formData: vi.fn().mockResolvedValue({
      get: (key: string) => map.get(key) || null,
    }),
  } as unknown as Request
}

describe('Company Logo Upload API (/api/protected/upload/logo)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('rejects unauthenticated requests with 401', async () => {
    vi.mocked(getAuthContext).mockResolvedValue(null)
    const req = createMockRequest(null)
    const res = await POST(req)
    expect(res.status).toBe(401)
    const json = await res.json()
    expect(json.error).toBe('Unauthorized')
  })

  it('rejects ordinary members with 403 Forbidden', async () => {
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: 'user-1',
      organizationId: 'org-test-123',
      role: 'member',
      isAdmin: false,
      isSuperAdmin: false,
      isDemo: false,
    } as any)

    const file = createMockFile(
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      'logo.png',
      'image/png'
    )
    const req = createMockRequest(file)
    const res = await POST(req)
    expect(res.status).toBe(403)
    const json = await res.json()
    expect(json.error).toBe('Forbidden')
  })

  it('rejects files over 2MB with 413', async () => {
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: 'user-1',
      organizationId: 'org-test-123',
      role: 'admin',
      isAdmin: true,
      isSuperAdmin: false,
      isDemo: false,
    } as any)

    const bigBuffer = new Uint8Array(2 * 1024 * 1024 + 10)
    const file = createMockFile(bigBuffer, 'huge-logo.png', 'image/png')

    const req = createMockRequest(file)
    const res = await POST(req)
    expect(res.status).toBe(413)
  })

  it('rejects disallowed file types (e.g. text/html, exe) with 400', async () => {
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: 'user-1',
      organizationId: 'org-test-123',
      role: 'owner',
      isAdmin: true,
      isSuperAdmin: false,
      isDemo: false,
    } as any)

    const file = createMockFile(
      new TextEncoder().encode('<html><body>not a logo</body></html>'),
      'malicious.html',
      'text/html'
    )

    const req = createMockRequest(file)
    const res = await POST(req)
    expect(res.status).toBe(400)
  })

  it('rejects malicious SVG containing <script> tags', async () => {
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: 'user-1',
      organizationId: 'org-test-123',
      role: 'owner',
      isAdmin: true,
      isSuperAdmin: false,
      isDemo: false,
    } as any)

    const maliciousSvg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    const file = createMockFile(new TextEncoder().encode(maliciousSvg), 'logo.svg', 'image/svg+xml')

    const req = createMockRequest(file)
    const res = await POST(req)
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toContain('SVG contains unsafe elements')
  })

  it('rejects malicious SVG containing inline event handlers like onload=', async () => {
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: 'user-1',
      organizationId: 'org-test-123',
      role: 'admin',
      isAdmin: true,
      isSuperAdmin: false,
      isDemo: false,
    } as any)

    const maliciousSvg = '<svg xmlns="http://www.w3.org/2000/svg" onload="fetch(\'/steal\')"></svg>'
    const file = createMockFile(new TextEncoder().encode(maliciousSvg), 'logo.svg', 'image/svg+xml')

    const req = createMockRequest(file)
    const res = await POST(req)
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toContain('SVG contains unsafe elements')
  })

  it('accepts clean valid SVG for authorized owner/admin', async () => {
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: 'user-1',
      organizationId: 'org-test-123',
      role: 'owner',
      isAdmin: true,
      isSuperAdmin: false,
      isDemo: false,
    } as any)

    const cleanSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="40" fill="green" /></svg>'
    const file = createMockFile(
      new TextEncoder().encode(cleanSvg),
      'valid-logo.svg',
      'image/svg+xml'
    )

    const req = createMockRequest(file)
    const res = await POST(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.url).toContain('/api/public/logo/org-test-123')
    expect(mockPut).toHaveBeenCalled()
  })

  it('accepts valid PNG with magic bytes for authorized owner/admin', async () => {
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: 'user-1',
      organizationId: 'org-test-123',
      role: 'admin',
      isAdmin: true,
      isSuperAdmin: false,
      isDemo: false,
    } as any)

    const validPngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ])
    const file = createMockFile(validPngBytes, 'shop-logo.png', 'image/png')

    const req = createMockRequest(file)
    const res = await POST(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.url).toContain('/api/public/logo/org-test-123')
    expect(mockPut).toHaveBeenCalled()
  })
})

describe('Company Details Settings Validation & Schema', () => {
  it('validates slogan and org number label with valid values', async () => {
    const { workshopSettingsSchema, SETTING_KEYS } = await import(
      '@/features/settings/Schema/settingsSchema'
    )

    const parsed = workshopSettingsSchema.safeParse({
      [SETTING_KEYS.WORKSHOP_ADDRESS]: 'Unit 3, 18 Harbourview Crescent\nRozelle NSW 2039',
      [SETTING_KEYS.WORKSHOP_SLOGAN]: 'Independent service and repair, every make',
      [SETTING_KEYS.ORG_NUMBER_LABEL]: 'ABN',
      [SETTING_KEYS.WORKSHOP_PHONE]: '+61 2 9555 0123',
      [SETTING_KEYS.WORKSHOP_EMAIL]: 'service@harbourview.example',
    })

    expect(parsed.success).toBe(true)
  })

  it('rejects slogan longer than 160 characters', async () => {
    const { workshopSettingsSchema, SETTING_KEYS } = await import(
      '@/features/settings/Schema/settingsSchema'
    )

    const tooLongSlogan = 'A'.repeat(161)
    const parsed = workshopSettingsSchema.safeParse({
      [SETTING_KEYS.WORKSHOP_SLOGAN]: tooLongSlogan,
    })

    expect(parsed.success).toBe(false)
  })

  it('rejects org number label longer than 40 characters', async () => {
    const { workshopSettingsSchema, SETTING_KEYS } = await import(
      '@/features/settings/Schema/settingsSchema'
    )

    const tooLongLabel = 'B'.repeat(41)
    const parsed = workshopSettingsSchema.safeParse({
      [SETTING_KEYS.ORG_NUMBER_LABEL]: tooLongLabel,
    })

    expect(parsed.success).toBe(false)
  })
})
