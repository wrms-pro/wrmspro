import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { txMock, dbMock, mockAuth } = vi.hoisted(() => {
  const txMock = {
    integrationConnection: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    integrationJob: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    integrationLog: {
      findMany: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
    appSetting: {
      findMany: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
  }
  const dbMock = {
    organization: {
      findMany: vi.fn(),
    },
  }
  return {
    txMock,
    dbMock,
    mockAuth: {
      userId: 'usr-admin',
      organizationId: 'org-sydney',
      role: 'admin',
      isSuperAdmin: false,
    },
  }
})

vi.mock('@/lib/tenant-db', () => ({
  withTenant: vi.fn(async (_orgId: string, fn: (tx: typeof txMock) => Promise<unknown>) =>
    fn(txMock)
  ),
}))

vi.mock('@/lib/db', () => ({
  db: dbMock,
}))

vi.mock('@/lib/with-auth', () => ({
  withAuth: vi.fn(async (handler: (ctx: typeof mockAuth) => Promise<unknown>) => {
    try {
      return { success: true, data: await handler(mockAuth) }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Failed' }
    }
  }),
}))

vi.mock('@/lib/demo', () => ({
  isDemoMode: false,
  demoGuard: vi.fn(),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

import { readMaskedIntegrationSettings } from '@/features/integrations/Actions/integrationActions'
import { listConnectionLogsCursor } from '@/features/integrations/Lib/connections'
import { createConnectorHttp, refreshUnderLock } from '@/features/integrations/Lib/http'
import { CATEGORY_LABELS, integrationCatalog } from '@/features/integrations/Lib/integrationCatalog'
import {
  BACKOFF_SECONDS,
  enqueueIntegrationJob,
  registerIntegrationJobHandler,
  runIntegrationJob,
} from '@/features/integrations/Lib/jobs'
import {
  buildAuthorizeUrl,
  getOAuthSpec,
  newState,
  organizationIdFromState,
  redirectUriFor,
} from '@/features/integrations/Lib/oauthPlatform'
import {
  openCredentials,
  resetVaultKeyForTests,
  sealCredentials,
} from '@/features/integrations/Lib/vault'
import { encryptSecret } from '@/lib/secret-crypto'
import { SECRET_MASK } from '@/lib/secret-settings'

describe('Integrations Connectors Platform Core', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetVaultKeyForTests()
    process.env.INTEGRATIONS_ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('seals credentials with AES-256-GCM and decrypts them only server-side', () => {
    const sealed = sealCredentials({ accessToken: 'xero-live-secret', refreshToken: 'ref-999' })
    expect(sealed.startsWith('v1.')).toBe(true)
    expect(sealed).not.toContain('xero-live-secret')
    expect(sealed).not.toContain('ref-999')

    const opened = openCredentials(sealed)
    expect(opened).toEqual({ accessToken: 'xero-live-secret', refreshToken: 'ref-999' })
  })

  it('never returns decrypted secrets from readMaskedIntegrationSettings', async () => {
    txMock.appSetting.findMany.mockResolvedValue([
      { key: 'accounting.xero.clientId', value: 'xero-cid' },
      { key: 'accounting.xero.clientSecret', value: encryptSecret('super-secret-value') },
      { key: 'accounting.xero.accessToken', value: encryptSecret('raw-access-token') },
      { key: 'storage.s3.secretAccessKey', value: encryptSecret('aws-secret-key') },
    ])

    const masked = await readMaskedIntegrationSettings('org-sydney')
    expect(masked['accounting.xero.clientId']).toBe('xero-cid')
    expect(masked['accounting.xero.clientSecret']).toBe(SECRET_MASK)
    expect(masked['accounting.xero.accessToken']).toBe(SECRET_MASK)
    expect(masked['storage.s3.secretAccessKey']).toBe(SECRET_MASK)
  })

  it('builds server-computed OAuth redirect URI and org-bound state', () => {
    const spec = getOAuthSpec('xero')
    expect(spec).not.toBeNull()
    const state = newState('org-sydney')
    expect(organizationIdFromState(state)).toBe('org-sydney')

    const redirectUri = redirectUriFor('https://www.wrmspro.com.au/', 'xero')
    expect(redirectUri).toBe('https://www.wrmspro.com.au/api/integrations/xero/oauth/callback')

    const authUrl = new URL(
      buildAuthorizeUrl({
        spec: spec!,
        client: { clientId: 'cid-au', clientSecret: 'sec-au', ownership: 'platform' },
        redirectUri,
        state,
      })
    )
    expect(authUrl.searchParams.get('redirect_uri')).toBe(redirectUri)
    expect(authUrl.searchParams.get('state')).toBe(state)
    expect(authUrl.searchParams.get('client_id')).toBe('cid-au')
  })

  it('refreshes OAuth tokens under a single per-connection lock and retries 429s', async () => {
    const expiredSealed = sealCredentials({
      accessToken: 'old-tok',
      refreshToken: 'rot-ref-1',
      expiresAt: Date.now() - 10_000,
      clientId: 'cid',
      clientSecret: 'csec',
    })
    txMock.integrationConnection.findFirst.mockResolvedValue({ credentials: expiredSealed })
    txMock.integrationConnection.updateMany.mockResolvedValue({ count: 1 })

    const fetchMock = vi
      .fn()
      // Single OAuth refresh call despite 2 parallel refreshUnderLock callers
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: 'fresh-tok',
            refresh_token: 'rot-ref-2',
            expires_in: 3600,
          }),
          {
            status: 200,
          }
        )
      )
      // First API call gets 429, second succeeds
      .mockResolvedValueOnce(
        new Response('rate limited', { status: 429, headers: { 'retry-after': '0' } })
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))

    vi.stubGlobal('fetch', fetchMock)

    const spec = getOAuthSpec('quickbooks')!
    const [r1, r2] = await Promise.all([
      refreshUnderLock('conn-1', 'org-sydney', spec),
      refreshUnderLock('conn-1', 'org-sydney', spec),
    ])
    expect(r1.accessToken).toBe('fresh-tok')
    expect(r2.accessToken).toBe('fresh-tok')
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const logFn = vi.fn().mockResolvedValue(undefined)
    const http = createConnectorHttp({
      connectionId: 'conn-1',
      organizationId: 'org-sydney',
      credentials: r1 as unknown as Record<string, unknown>,
      auth: { oauth: spec },
      log: logFn,
      retryDelayOverrideMs: () => 1,
    })

    const data = await http.json<{ ok: boolean }>('https://quickbooks.api.intuit.com/test')
    expect(data.ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('queues with idempotency, applies exponential backoff, and dead-letters after maxAttempts', async () => {
    txMock.integrationJob.findUnique.mockResolvedValueOnce(null)
    txMock.integrationJob.create.mockResolvedValueOnce({ id: 'job-1' })

    const jobId = await enqueueIntegrationJob({
      connectionId: 'conn-1',
      organizationId: 'org-sydney',
      kind: 'test.failing-sync',
      idempotencyKey: 'wo:123',
    })
    expect(jobId).toBe('job-1')

    registerIntegrationJobHandler('test.failing-sync', async () => {
      throw new Error('Upstream timeout')
    })

    // Attempt 1 of 5 -> queued with BACKOFF_SECONDS[0] = 60s
    txMock.integrationJob.updateMany.mockResolvedValue({ count: 1 })
    txMock.integrationJob.findFirst.mockResolvedValueOnce({
      id: 'job-1',
      connectionId: 'conn-1',
      organizationId: 'org-sydney',
      kind: 'test.failing-sync',
      attempts: 0,
      maxAttempts: 5,
      payload: {},
    })
    txMock.integrationConnection.findFirst.mockResolvedValueOnce({
      id: 'conn-1',
      connectorId: 'xero',
      status: 'active',
      credentials: null,
      settings: {},
    })
    await runIntegrationJob('org-sydney', 'job-1')
    expect(BACKOFF_SECONDS[0]).toBe(60)
    expect(txMock.integrationJob.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'queued', attempts: 1 }),
      })
    )

    // Attempt 5 of 5 -> moved to dead-letter & connection set to error
    txMock.integrationJob.findFirst.mockResolvedValueOnce({
      id: 'job-1',
      connectionId: 'conn-1',
      organizationId: 'org-sydney',
      kind: 'test.failing-sync',
      attempts: 4,
      maxAttempts: 5,
      payload: {},
    })
    txMock.integrationConnection.findFirst.mockResolvedValueOnce({
      id: 'conn-1',
      connectorId: 'xero',
      status: 'active',
      credentials: null,
      settings: {},
    })
    await runIntegrationJob('org-sydney', 'job-1')
    expect(txMock.integrationJob.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'dead', attempts: 5 }),
      })
    )
    expect(txMock.integrationConnection.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'error' }),
      })
    )
  })

  it('paginates per-connection logs strictly with keyset cursor', async () => {
    txMock.integrationConnection.findFirst.mockResolvedValue({ id: 'conn-1' })
    txMock.integrationLog.findMany.mockResolvedValue([
      {
        id: 'log-3',
        level: 'info',
        message: 'Latest',
        details: null,
        jobId: null,
        createdAt: new Date('2026-12-16T05:00:00Z'),
      },
      {
        id: 'log-2',
        level: 'warn',
        message: 'Retry',
        details: null,
        jobId: 'j1',
        createdAt: new Date('2026-12-16T04:00:00Z'),
      },
      {
        id: 'log-1',
        level: 'info',
        message: 'Connected',
        details: null,
        jobId: null,
        createdAt: new Date('2026-12-16T03:00:00Z'),
      },
    ])

    const page = await listConnectionLogsCursor('org-sydney', 'xero', { limit: 2 })
    expect(page.items).toHaveLength(2)
    expect(page.nextCursor).toBe('log-2')
  })

  it('includes AU-adapted categories, docs links, and regional disclaimers in catalog', () => {
    expect(CATEGORY_LABELS.storage).toBe('Files & Backup')
    expect(CATEGORY_LABELS['repair-data']).toBe('Repair data')

    const list = integrationCatalog({}, {
      ai: true,
      api: true,
      smtp: true,
      sms: true,
      whatsapp: true,
      telegram: true,
      payments: true,
    } as never)
    const openLabor = list.find((i) => i.id === 'openlaborproject')
    expect(openLabor?.category).toBe('repair-data')
    expect(openLabor?.description).toContain('North American')
    expect(list.every((i) => Boolean(i.docsHref))).toBe(true)

    const vegvesen = list.find((i) => i.id === 'vegvesen')
    expect(vegvesen?.description).toContain('Not applicable to Australian rego')
  })
})
