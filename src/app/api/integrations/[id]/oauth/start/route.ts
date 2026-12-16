import { NextResponse } from 'next/server'
import {
  buildAuthorizeUrl,
  getOAuthSpec,
  newCodeVerifier,
  newState,
  redirectUriFor,
  resolveClient,
} from '@/features/integrations/Lib/oauthPlatform'
import { openCredentials, sealCredentials } from '@/features/integrations/Lib/vault'
import { appUrl } from '@/lib/app-url'
import { getAuthContext } from '@/lib/get-auth-context'
import { withTenant } from '@/lib/tenant-db'

const APP_SETTING_CLIENT_MAP: Record<string, { idKey: string; secretKey: string }> = {
  'google-calendar': {
    idKey: 'calendar.google.clientId',
    secretKey: 'calendar.google.clientSecret',
  },
  'microsoft-365': {
    idKey: 'calendar.microsoft.clientId',
    secretKey: 'calendar.microsoft.clientSecret',
  },
  zoom: {
    idKey: 'video.zoom.clientId',
    secretKey: 'video.zoom.clientSecret',
  },
  quickbooks: {
    idKey: 'accounting.quickbooks.clientId',
    secretKey: 'accounting.quickbooks.clientSecret',
  },
  xero: {
    idKey: 'accounting.xero.clientId',
    secretKey: 'accounting.xero.clientSecret',
  },
  zoho: {
    idKey: 'accounting.zoho.clientId',
    secretKey: 'accounting.zoho.clientSecret',
  },
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await getAuthContext()
  if (!auth) {
    return NextResponse.redirect(new URL('/auth/sign-in', request.url))
  }
  if (!auth.isSuperAdmin && auth.role !== 'owner' && auth.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const spec = getOAuthSpec(id)
  if (!spec) {
    return NextResponse.json({ error: `Unsupported OAuth connector: ${id}` }, { status: 400 })
  }

  const keySpec = APP_SETTING_CLIENT_MAP[id]
  const existing = await withTenant(auth.organizationId, async (tx) => {
    const conn = await tx.integrationConnection.findFirst({
      where: { organizationId: auth.organizationId, connectorId: id },
      select: { id: true, credentials: true },
    })
    const settingRows = keySpec
      ? await tx.appSetting.findMany({
          where: {
            organizationId: auth.organizationId,
            key: { in: [keySpec.idKey, keySpec.secretKey] },
          },
          select: { key: true, value: true },
          take: 10,
        })
      : []
    return { conn, settingRows }
  })

  const vaultCreds = openCredentials(existing.conn?.credentials)
  const settingsMap = Object.fromEntries(existing.settingRows.map((r) => [r.key, r.value]))
  if (keySpec && !vaultCreds.clientId && settingsMap[keySpec.idKey]) {
    const { decryptSecret } = await import('@/lib/secret-crypto')
    vaultCreds.clientId = settingsMap[keySpec.idKey]
    vaultCreds.clientSecret = decryptSecret(settingsMap[keySpec.secretKey] ?? '')
  }

  const client = resolveClient(spec, vaultCreds)
  if (!client) {
    return NextResponse.redirect(
      new URL(`/settings/integrations/${id}?error=missing_client_credentials`, appUrl('/'))
    )
  }

  const state = newState(auth.organizationId)
  const codeVerifier = spec.pkce ? newCodeVerifier() : undefined
  const nextSealed = sealCredentials({
    ...vaultCreds,
    ...(codeVerifier && { codeVerifier }),
  })

  await withTenant(auth.organizationId, async (tx) => {
    if (existing.conn) {
      await tx.integrationConnection.update({
        where: { id: existing.conn.id },
        data: { oauthState: state, credentials: nextSealed },
      })
    } else {
      await tx.integrationConnection.create({
        data: {
          organizationId: auth.organizationId,
          connectorId: id,
          status: 'pending',
          oauthState: state,
          credentials: nextSealed,
          createdById: auth.userId,
        },
      })
    }
  })

  const redirectUri = redirectUriFor(appUrl('/'), id)
  const url = buildAuthorizeUrl({
    spec,
    client,
    redirectUri,
    state,
    codeVerifier,
  })
  return NextResponse.redirect(url)
}
