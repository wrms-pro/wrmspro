import { NextResponse } from 'next/server'
import { getGoogleOAuthUrl } from '@/features/integrations/Adapters/googleCalendarAdapter'
import { getMicrosoftOAuthUrl } from '@/features/integrations/Adapters/microsoftCalendarAdapter'
import { getQuickBooksOAuthUrl } from '@/features/integrations/Adapters/quickbooksAdapter'
import { getZoomOAuthUrl } from '@/features/integrations/Adapters/zoomAdapter'
import { generateCodeVerifier, generateOAuthState } from '@/features/integrations/Lib/oauthManager'
import { getLayoutData } from '@/lib/get-layout-data'
import { withTenant } from '@/lib/tenant-db'

interface RouteParams {
  params: Promise<{ provider: string }>
}

export async function GET(request: Request, { params }: RouteParams) {
  const { provider } = await params
  const data = await getLayoutData()

  if (data.status !== 'ok') {
    return NextResponse.redirect(new URL('/auth/sign-in', request.url))
  }

  const { organizationId, userId } = data
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : new URL(request.url).origin)

  const redirectUri = `${appUrl.replace(/\/$/, '')}/api/integrations/oauth/${provider}/callback`

  // Read tenant settings for client credentials
  const rows = await withTenant(organizationId, (tx) =>
    tx.appSetting.findMany({
      where: {
        organizationId,
        key: {
          in: [
            'calendar.google.clientId',
            'calendar.microsoft.clientId',
            'video.zoom.clientId',
            'accounting.quickbooks.clientId',
          ],
        },
      },
      select: { key: true, value: true },
    })
  )
  const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]))

  const state = generateOAuthState()
  const codeVerifier = generateCodeVerifier()

  // Save OAuth state for verification on callback (expires in 15 mins)
  await withTenant(organizationId, (tx) =>
    tx.appSetting.upsert({
      where: { organizationId_key: { organizationId, key: `oauth.state.${state}` } },
      update: {
        value: JSON.stringify({ provider, codeVerifier, createdAt: Date.now() }),
      },
      create: {
        organizationId,
        userId,
        key: `oauth.state.${state}`,
        value: JSON.stringify({ provider, codeVerifier, createdAt: Date.now() }),
      },
    })
  )

  let authUrl: string | null = null

  if (provider === 'google' || provider === 'google-calendar') {
    const clientId =
      settings['calendar.google.clientId'] || process.env.GOOGLE_INTEGRATION_CLIENT_ID
    if (!clientId) {
      return NextResponse.redirect(
        new URL('/settings/integrations/google-calendar?error=missing_client_id', request.url)
      )
    }
    authUrl = getGoogleOAuthUrl(clientId, redirectUri, state, codeVerifier)
  } else if (provider === 'microsoft' || provider === 'microsoft-365') {
    const clientId =
      settings['calendar.microsoft.clientId'] || process.env.MICROSOFT_INTEGRATION_CLIENT_ID
    if (!clientId) {
      return NextResponse.redirect(
        new URL('/settings/integrations/microsoft-365?error=missing_client_id', request.url)
      )
    }
    authUrl = getMicrosoftOAuthUrl(clientId, redirectUri, state, codeVerifier)
  } else if (provider === 'zoom') {
    const clientId = settings['video.zoom.clientId'] || process.env.ZOOM_INTEGRATION_CLIENT_ID
    if (!clientId) {
      return NextResponse.redirect(
        new URL('/settings/integrations/zoom?error=missing_client_id', request.url)
      )
    }
    authUrl = getZoomOAuthUrl(clientId, redirectUri, state, codeVerifier)
  } else if (provider === 'quickbooks') {
    const clientId =
      settings['accounting.quickbooks.clientId'] || process.env.QUICKBOOKS_INTEGRATION_CLIENT_ID
    if (!clientId) {
      return NextResponse.redirect(
        new URL('/settings/integrations/quickbooks?error=missing_client_id', request.url)
      )
    }
    authUrl = getQuickBooksOAuthUrl(clientId, redirectUri, state)
  }

  if (!authUrl) {
    return NextResponse.redirect(
      new URL(`/settings/integrations?error=unsupported_provider_${provider}`, request.url)
    )
  }

  return NextResponse.redirect(authUrl)
}
