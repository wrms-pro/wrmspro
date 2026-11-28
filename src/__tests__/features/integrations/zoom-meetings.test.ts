import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createZoomMeeting,
  deleteZoomMeeting,
  exchangeZoomCode,
  getZoomOAuthUrl,
} from '@/features/integrations/Adapters/zoomAdapter'

describe('Zoom Video Consultations Integration Adapter', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('generates Zoom OAuth 2.0 authorization URL with PKCE', () => {
    const url = getZoomOAuthUrl(
      'zoom-client-id-abc',
      'https://app.wrmspro.com.au/api/integrations/oauth/zoom/callback',
      'zoom-state-nonce',
      'zoom-verifier'
    )

    expect(url).toContain('zoom.us/oauth/authorize')
    expect(url).toContain('client_id=zoom-client-id-abc')
    expect(url).toContain('code_challenge_method=S256')
    expect(url).toContain('meeting%3Awrite%3Ameeting')
  })

  it('exchanges code using Basic authorization header', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        access_token: 'zoom-access-123',
        refresh_token: 'zoom-refresh-123',
        expires_in: 3600,
        token_type: 'bearer',
      }),
    })
    vi.stubGlobal('fetch', mockFetch)

    const payload = await exchangeZoomCode(
      'my-client-id',
      'my-client-secret',
      'https://app.wrmspro.com.au/api/integrations/oauth/zoom/callback',
      'auth-code-123',
      'zoom-verifier'
    )

    expect(payload.accessToken).toBe('zoom-access-123')
    expect(payload.refreshToken).toBe('zoom-refresh-123')

    const expectedCredentials = Buffer.from('my-client-id:my-client-secret').toString('base64')
    expect(mockFetch).toHaveBeenCalledWith(
      'https://zoom.us/oauth/token',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: `Basic ${expectedCredentials}`,
        }),
      })
    )
  })

  it('creates scheduled video consultation and separates customer join URL from host start URL', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: 98765432101,
        join_url: 'https://zoom.us/j/98765432101?pwd=safeCustomerPassword',
        start_url: 'https://zoom.us/s/98765432101?zak=SECRET_HOST_TOKEN',
        password: 'safeCustomerPassword',
      }),
    })
    vi.stubGlobal('fetch', mockFetch)

    const result = await createZoomMeeting('zoom-token', {
      topic: 'WRMS Pro Video Inspection - Subaru Outback',
      startIso: '2026-11-27T14:00:00+11:00',
      durationMinutes: 30,
      timezone: 'Australia/Sydney',
      agenda: 'Discuss transmission findings and brake pad wear with customer',
      joinBeforeHost: true,
    })

    expect(result.meetingId).toBe('98765432101')
    expect(result.joinUrl).toContain('pwd=safeCustomerPassword')
    // Verify startUrl contains host secret zak token, distinct from customer joinUrl
    expect(result.startUrl).toContain('zak=SECRET_HOST_TOKEN')
    expect(result.joinUrl).not.toContain('zak=SECRET_HOST_TOKEN')

    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.zoom.us/v2/users/me/meetings',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer zoom-token' }),
        body: expect.stringContaining('"topic":"WRMS Pro Video Inspection - Subaru Outback"'),
      })
    )
  })

  it('deletes Zoom scheduled meeting', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
    })
    vi.stubGlobal('fetch', mockFetch)

    await deleteZoomMeeting('zoom-token', '98765432101')
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.zoom.us/v2/meetings/98765432101',
      expect.objectContaining({ method: 'DELETE' })
    )
  })

  it('throws descriptive error when Zoom API rejects request', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ message: 'Access token is expired or invalid.' }),
    })
    vi.stubGlobal('fetch', mockFetch)

    await expect(
      createZoomMeeting('invalid-token', {
        topic: 'Test',
        startIso: '2026-11-27T14:00:00Z',
        durationMinutes: 30,
      })
    ).rejects.toThrow(/Zoom API create meeting error \(401\)/)
  })
})
