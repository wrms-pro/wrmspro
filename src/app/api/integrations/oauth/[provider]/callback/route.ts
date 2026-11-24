import { NextResponse } from 'next/server'
import { exchangeGoogleCode } from '@/features/integrations/Adapters/googleCalendarAdapter'
import { exchangeMicrosoftCode } from '@/features/integrations/Adapters/microsoftCalendarAdapter'
import { exchangeQuickBooksCode } from '@/features/integrations/Adapters/quickbooksAdapter'
import { exchangeZoomCode } from '@/features/integrations/Adapters/zoomAdapter'
import { getLayoutData } from '@/lib/get-layout-data'
import { withTenant } from '@/lib/tenant-db'

interface RouteParams {
  params: Promise<{ provider: string }>
}

export async function GET(request: Request, { params }: RouteParams) {
  const { provider } = await params
  const url = new URL(request.url)
  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  const realmId = url.searchParams.get('realmId')
  const error = url.searchParams.get('error')
  const errorDescription = url.searchParams.get('error_description')

  const baseSettingsUrl = '/settings/integrations'

  if (error) {
    return NextResponse.redirect(
      new URL(
        `${baseSettingsUrl}?error=${encodeURIComponent(errorDescription || error)}`,
        request.url
      )
    )
  }

  if (!code || !state) {
    return NextResponse.redirect(
      new URL(`${baseSettingsUrl}?error=missing_code_or_state`, request.url)
    )
  }

  const data = await getLayoutData()
  if (data.status !== 'ok') {
    return NextResponse.redirect(new URL('/auth/sign-in', request.url))
  }

  const { organizationId, userId } = data

  // Verify and consume stored state
  const stateSetting = await withTenant(organizationId, (tx) =>
    tx.appSetting.findUnique({
      where: { organizationId_key: { organizationId, key: `oauth.state.${state}` } },
    })
  )

  if (!stateSetting) {
    return NextResponse.redirect(
      new URL(`${baseSettingsUrl}?error=invalid_or_expired_state`, request.url)
    )
  }

  // Delete consumed state
  await withTenant(organizationId, (tx) =>
    tx.appSetting.delete({
      where: { organizationId_key: { organizationId, key: `oauth.state.${state}` } },
    })
  )

  let stateData: { provider: string; codeVerifier?: string; createdAt: number }
  try {
    stateData = JSON.parse(stateSetting.value)
  } catch {
    return NextResponse.redirect(new URL(`${baseSettingsUrl}?error=corrupt_state`, request.url))
  }

  // Check 15-minute expiration
  if (Date.now() - stateData.createdAt > 15 * 60 * 1000) {
    return NextResponse.redirect(new URL(`${baseSettingsUrl}?error=expired_state`, request.url))
  }

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : url.origin)
  const redirectUri = `${appUrl.replace(/\/$/, '')}/api/integrations/oauth/${provider}/callback`

  // Read saved client credentials from tenant settings
  const rows = await withTenant(organizationId, (tx) =>
    tx.appSetting.findMany({
      where: { organizationId, key: { startsWith: 'calendar.' } },
      select: { key: true, value: true },
    })
  )
  const allSettings = Object.fromEntries(rows.map((r) => [r.key, r.value]))

  try {
    if (provider === 'google' || provider === 'google-calendar') {
      const clientId =
        allSettings['calendar.google.clientId'] || process.env.GOOGLE_INTEGRATION_CLIENT_ID || ''
      const clientSecret =
        allSettings['calendar.google.clientSecret'] ||
        process.env.GOOGLE_INTEGRATION_CLIENT_SECRET ||
        ''
      const tokenPayload = await exchangeGoogleCode(
        clientId,
        clientSecret,
        redirectUri,
        code,
        stateData.codeVerifier || ''
      )

      await withTenant(organizationId, async (tx) => {
        const toSave = [
          { key: 'calendar.google.accessToken', value: tokenPayload.accessToken },
          { key: 'calendar.google.expiresAt', value: String(tokenPayload.expiresAt || '') },
        ]
        if (tokenPayload.refreshToken) {
          toSave.push({ key: 'calendar.google.refreshToken', value: tokenPayload.refreshToken })
        }
        for (const item of toSave) {
          await tx.appSetting.upsert({
            where: { organizationId_key: { organizationId, key: item.key } },
            update: { value: item.value },
            create: { organizationId, userId, key: item.key, value: item.value },
          })
        }
      })
    } else if (provider === 'microsoft' || provider === 'microsoft-365') {
      const clientId =
        allSettings['calendar.microsoft.clientId'] ||
        process.env.MICROSOFT_INTEGRATION_CLIENT_ID ||
        ''
      const clientSecret =
        allSettings['calendar.microsoft.clientSecret'] ||
        process.env.MICROSOFT_INTEGRATION_CLIENT_SECRET ||
        ''
      const tokenPayload = await exchangeMicrosoftCode(
        clientId,
        clientSecret,
        redirectUri,
        code,
        stateData.codeVerifier || ''
      )

      await withTenant(organizationId, async (tx) => {
        const toSave = [
          { key: 'calendar.microsoft.accessToken', value: tokenPayload.accessToken },
          { key: 'calendar.microsoft.expiresAt', value: String(tokenPayload.expiresAt || '') },
        ]
        if (tokenPayload.refreshToken) {
          toSave.push({ key: 'calendar.microsoft.refreshToken', value: tokenPayload.refreshToken })
        }
        for (const item of toSave) {
          await tx.appSetting.upsert({
            where: { organizationId_key: { organizationId, key: item.key } },
            update: { value: item.value },
            create: { organizationId, userId, key: item.key, value: item.value },
          })
        }
      })
    } else if (provider === 'zoom') {
      const zoomRows = await withTenant(organizationId, (tx) =>
        tx.appSetting.findMany({
          where: { organizationId, key: { startsWith: 'video.zoom.' } },
          select: { key: true, value: true },
        })
      )
      const zoomSettings = Object.fromEntries(zoomRows.map((r) => [r.key, r.value]))
      const clientId =
        zoomSettings['video.zoom.clientId'] || process.env.ZOOM_INTEGRATION_CLIENT_ID || ''
      const clientSecret =
        zoomSettings['video.zoom.clientSecret'] || process.env.ZOOM_INTEGRATION_CLIENT_SECRET || ''
      const tokenPayload = await exchangeZoomCode(
        clientId,
        clientSecret,
        redirectUri,
        code,
        stateData.codeVerifier || ''
      )

      await withTenant(organizationId, async (tx) => {
        const toSave = [
          { key: 'video.zoom.accessToken', value: tokenPayload.accessToken },
          { key: 'video.zoom.expiresAt', value: String(tokenPayload.expiresAt || '') },
        ]
        if (tokenPayload.refreshToken) {
          toSave.push({ key: 'video.zoom.refreshToken', value: tokenPayload.refreshToken })
        }
        for (const item of toSave) {
          await tx.appSetting.upsert({
            where: { organizationId_key: { organizationId, key: item.key } },
            update: { value: item.value },
            create: { organizationId, userId, key: item.key, value: item.value },
          })
        }
      })
    } else if (provider === 'quickbooks') {
      const qbRows = await withTenant(organizationId, (tx) =>
        tx.appSetting.findMany({
          where: { organizationId, key: { startsWith: 'accounting.quickbooks.' } },
          select: { key: true, value: true },
        })
      )
      const qbSettings = Object.fromEntries(qbRows.map((r) => [r.key, r.value]))
      const clientId =
        qbSettings['accounting.quickbooks.clientId'] ||
        process.env.QUICKBOOKS_INTEGRATION_CLIENT_ID ||
        ''
      const clientSecret =
        qbSettings['accounting.quickbooks.clientSecret'] ||
        process.env.QUICKBOOKS_INTEGRATION_CLIENT_SECRET ||
        ''
      const tokenPayload = await exchangeQuickBooksCode(clientId, clientSecret, redirectUri, code)

      await withTenant(organizationId, async (tx) => {
        const toSave = [
          { key: 'accounting.quickbooks.accessToken', value: tokenPayload.accessToken },
          { key: 'accounting.quickbooks.expiresAt', value: String(tokenPayload.expiresAt || '') },
        ]
        if (tokenPayload.refreshToken) {
          toSave.push({
            key: 'accounting.quickbooks.refreshToken',
            value: tokenPayload.refreshToken,
          })
        }
        if (realmId || tokenPayload.realmId) {
          toSave.push({
            key: 'accounting.quickbooks.realmId',
            value: (realmId || tokenPayload.realmId)!,
          })
        }
        for (const item of toSave) {
          await tx.appSetting.upsert({
            where: { organizationId_key: { organizationId, key: item.key } },
            update: { value: item.value },
            create: { organizationId, userId, key: item.key, value: item.value },
          })
        }
      })
    }

    return NextResponse.redirect(new URL(`${baseSettingsUrl}?connected=${provider}`, request.url))
  } catch (err: any) {
    return NextResponse.redirect(
      new URL(
        `${baseSettingsUrl}?error=${encodeURIComponent(err.message || 'OAuth exchange failed')}`,
        request.url
      )
    )
  }
}
