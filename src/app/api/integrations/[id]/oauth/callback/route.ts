import { NextResponse } from 'next/server'
import { writeConnectionLog } from '@/features/integrations/Lib/connections'
import {
  exchangeCode,
  getOAuthSpec,
  organizationIdFromState,
  redirectUriFor,
  resolveClient,
} from '@/features/integrations/Lib/oauthPlatform'
import type { OAuthCredentials } from '@/features/integrations/Lib/platformTypes'
import { openCredentials, sealCredentials } from '@/features/integrations/Lib/vault'
import { appUrl } from '@/lib/app-url'
import { getAuthContext } from '@/lib/get-auth-context'
import { requestLogger } from '@/lib/request-context'
import { encryptSecret } from '@/lib/secret-crypto'
import { withTenant } from '@/lib/tenant-db'

const APP_TOKEN_PREFIX: Record<string, string> = {
  'google-calendar': 'calendar.google',
  'microsoft-365': 'calendar.microsoft',
  zoom: 'video.zoom',
  quickbooks: 'accounting.quickbooks',
  xero: 'accounting.xero',
  zoho: 'accounting.zoho',
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const url = new URL(request.url)
  const errorParam = url.searchParams.get('error')
  if (errorParam) {
    return NextResponse.redirect(
      new URL(`/settings/integrations/${id}?error=${encodeURIComponent(errorParam)}`, appUrl('/'))
    )
  }

  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  if (!code || !state) {
    return NextResponse.redirect(
      new URL(`/settings/integrations/${id}?error=missing_oauth_params`, appUrl('/'))
    )
  }

  const auth = await getAuthContext()
  if (!auth) {
    return NextResponse.redirect(new URL('/auth/sign-in', appUrl('/')))
  }
  const stateOrg = organizationIdFromState(state)
  if (!stateOrg || stateOrg !== auth.organizationId) {
    return NextResponse.json({ error: 'Invalid OAuth state for organization' }, { status: 403 })
  }

  const spec = getOAuthSpec(id)
  if (!spec) {
    return NextResponse.json({ error: `Unsupported OAuth connector: ${id}` }, { status: 400 })
  }

  const conn = await withTenant(auth.organizationId, (tx) =>
    tx.integrationConnection.findFirst({
      where: {
        organizationId: auth.organizationId,
        connectorId: id,
        oauthState: state,
      },
      select: { id: true, credentials: true },
    })
  )
  if (!conn) {
    return NextResponse.redirect(
      new URL(`/settings/integrations/${id}?error=expired_oauth_state`, appUrl('/'))
    )
  }

  const previous = openCredentials(conn.credentials) as OAuthCredentials
  const client = resolveClient(spec, previous as unknown as Record<string, unknown>)
  if (!client) {
    return NextResponse.redirect(
      new URL(`/settings/integrations/${id}?error=missing_client_credentials`, appUrl('/'))
    )
  }

  const extras: Record<string, string> = {}
  for (const [k, v] of url.searchParams.entries()) {
    if (k !== 'code' && k !== 'state') extras[k] = v
  }

  let nextTokens: OAuthCredentials
  try {
    nextTokens = await exchangeCode({
      spec,
      client,
      code,
      redirectUri: redirectUriFor(appUrl('/'), id),
      codeVerifier: typeof previous.codeVerifier === 'string' ? previous.codeVerifier : undefined,
      state,
      previous,
      callbackExtras: extras,
    })
  } catch (err) {
    const reqLog = await requestLogger({ route: 'integrations/oauth/callback', connectorId: id })
    reqLog.error('OAuth code exchange failed', { err })
    await writeConnectionLog({
      organizationId: auth.organizationId,
      connectionId: conn.id,
      level: 'error',
      message: 'OAuth token exchange failed',
    })
    return NextResponse.redirect(
      new URL(`/settings/integrations/${id}?error=oauth_exchange_failed`, appUrl('/'))
    )
  }

  const sealed = sealCredentials(nextTokens as unknown as Record<string, unknown>)
  const realmId = url.searchParams.get('realmId')

  await withTenant(auth.organizationId, async (tx) => {
    await tx.integrationConnection.update({
      where: { id: conn.id },
      data: {
        credentials: sealed,
        status: 'active',
        oauthState: null,
        lastHealthAt: new Date(),
        lastError: null,
        scopes: nextTokens.scope ?? null,
        ...(realmId && { externalAccountId: realmId }),
      },
    })

    // Sync encrypted credentials into legacy AppSetting keys so existing adapters work identically
    const prefix = APP_TOKEN_PREFIX[id]
    if (prefix) {
      const pairs: Array<[string, string]> = [
        [`${prefix}.accessToken`, encryptSecret(nextTokens.accessToken)],
      ]
      if (nextTokens.refreshToken) {
        pairs.push([`${prefix}.refreshToken`, encryptSecret(nextTokens.refreshToken)])
      }
      if (nextTokens.expiresAt) {
        pairs.push([`${prefix}.expiresAt`, String(nextTokens.expiresAt)])
      }
      if (realmId && id === 'quickbooks') {
        pairs.push([`${prefix}.realmId`, realmId])
      }
      for (const [key, value] of pairs) {
        await tx.appSetting.upsert({
          where: { organizationId_key: { organizationId: auth.organizationId, key } },
          update: { value },
          create: { organizationId: auth.organizationId, userId: auth.userId, key, value },
        })
      }
    }
  })

  await writeConnectionLog({
    organizationId: auth.organizationId,
    connectionId: conn.id,
    level: 'info',
    message: `Connected ${id} via OAuth 2.0`,
  })

  return NextResponse.redirect(new URL(`/settings/integrations/${id}?connected=1`, appUrl('/')))
}
