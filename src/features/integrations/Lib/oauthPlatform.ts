/**
 * Unified OAuth 2.0 router utilities for WRMS Pro connectors.
 * Adapted from TorqVoice (Elastic License 2.0).
 */

import { createHash, randomBytes } from 'node:crypto'
import type { OAuth2Spec, OAuthCredentials } from './platformTypes'

export interface OAuthClient {
  clientId: string
  clientSecret: string
  ownership: 'platform' | 'tenant'
}

export const OAUTH_CONNECTOR_SPECS: Record<string, OAuth2Spec> = {
  'google-calendar': {
    type: 'oauth2',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scopes: ['https://www.googleapis.com/auth/calendar'],
    tokenAuth: 'post',
    pkce: true,
    authorizeParams: { access_type: 'offline', prompt: 'consent' },
    platformEnv: {
      clientId: 'GOOGLE_INTEGRATION_CLIENT_ID',
      clientSecret: 'GOOGLE_INTEGRATION_CLIENT_SECRET',
    },
  },
  'microsoft-365': {
    type: 'oauth2',
    authorizeUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    scopes: ['offline_access', 'Calendars.ReadWrite', 'User.Read'],
    tokenAuth: 'post',
    pkce: true,
    platformEnv: {
      clientId: 'MICROSOFT_INTEGRATION_CLIENT_ID',
      clientSecret: 'MICROSOFT_INTEGRATION_CLIENT_SECRET',
    },
  },
  zoom: {
    type: 'oauth2',
    authorizeUrl: 'https://zoom.us/oauth/authorize',
    tokenUrl: 'https://zoom.us/oauth/token',
    scopes: ['meeting:write:admin', 'user:read'],
    tokenAuth: 'basic',
    pkce: true,
    platformEnv: {
      clientId: 'ZOOM_INTEGRATION_CLIENT_ID',
      clientSecret: 'ZOOM_INTEGRATION_CLIENT_SECRET',
    },
  },
  quickbooks: {
    type: 'oauth2',
    authorizeUrl: 'https://appcenter.intuit.com/connect/oauth2',
    tokenUrl: 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer',
    scopes: ['com.intuit.quickbooks.accounting'],
    tokenAuth: 'basic',
    pkce: true,
    platformEnv: {
      clientId: 'QUICKBOOKS_INTEGRATION_CLIENT_ID',
      clientSecret: 'QUICKBOOKS_INTEGRATION_CLIENT_SECRET',
    },
  },
  xero: {
    type: 'oauth2',
    authorizeUrl: 'https://login.xero.com/identity/connect/authorize',
    tokenUrl: 'https://identity.xero.com/connect/token',
    scopes: [
      'offline_access',
      'accounting.transactions',
      'accounting.contacts',
      'accounting.settings.read',
    ],
    tokenAuth: 'basic',
    pkce: true,
    platformEnv: {
      clientId: 'XERO_CLIENT_ID',
      clientSecret: 'XERO_CLIENT_SECRET',
    },
  },
  zoho: {
    type: 'oauth2',
    authorizeUrl: 'https://accounts.zoho.com.au/oauth/v2/auth',
    tokenUrl: 'https://accounts.zoho.com.au/oauth/v2/token',
    scopes: ['ZohoBooks.fullaccess.all'],
    tokenAuth: 'post',
    authorizeParams: { access_type: 'offline', prompt: 'consent' },
    regionalTokenServer: {
      param: 'accounts-server',
      path: '/oauth/v2/token',
      allowedHosts: [
        'accounts.zoho.com.au',
        'accounts.zoho.com',
        'accounts.zoho.eu',
        'accounts.zoho.in',
      ],
    },
    platformEnv: {
      clientId: 'ZOHO_CLIENT_ID',
      clientSecret: 'ZOHO_CLIENT_SECRET',
    },
  },
}

export function getOAuthSpec(connectorId: string): OAuth2Spec | null {
  return OAUTH_CONNECTOR_SPECS[connectorId] ?? null
}

export function platformClient(spec: OAuth2Spec): OAuthClient | null {
  if (!spec.platformEnv) return null
  const clientId = process.env[spec.platformEnv.clientId]?.trim()
  const clientSecret = process.env[spec.platformEnv.clientSecret]?.trim()
  if (!clientId || !clientSecret) return null
  return { clientId, clientSecret, ownership: 'platform' }
}

export function resolveClient(
  spec: OAuth2Spec,
  credentials: Record<string, unknown>
): OAuthClient | null {
  const platform = platformClient(spec)
  if (platform) return platform
  const clientId = typeof credentials.clientId === 'string' ? credentials.clientId : ''
  const clientSecret = typeof credentials.clientSecret === 'string' ? credentials.clientSecret : ''
  if (clientId && clientSecret) return { clientId, clientSecret, ownership: 'tenant' }
  return null
}

/**
 * Always computes the OAuth callback URL on the server so client payloads
 * can never redirect tokens to arbitrary origins.
 */
export function redirectUriFor(appBaseUrl: string, connectorId: string): string {
  return `${appBaseUrl.replace(/\/$/, '')}/api/integrations/${encodeURIComponent(connectorId)}/oauth/callback`
}

export function newState(organizationId: string): string {
  return `${organizationId}.${randomBytes(24).toString('base64url')}`
}

export function organizationIdFromState(state: string): string | null {
  const dot = state.indexOf('.')
  if (dot <= 0) return null
  return state.slice(0, dot)
}

export function newCodeVerifier(): string {
  return randomBytes(48).toString('base64url')
}

function codeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url')
}

export function buildAuthorizeUrl(input: {
  spec: OAuth2Spec
  client: OAuthClient
  redirectUri: string
  state: string
  codeVerifier?: string
}): string {
  const url = new URL(input.spec.authorizeUrl)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', input.client.clientId)
  url.searchParams.set('redirect_uri', input.redirectUri)
  if (input.spec.scopes.length > 0) {
    url.searchParams.set('scope', input.spec.scopes.join(input.spec.scopeSeparator ?? ' '))
  }
  url.searchParams.set('state', input.state)
  for (const [k, v] of Object.entries(input.spec.authorizeParams ?? {})) {
    url.searchParams.set(k, v)
  }
  if (input.codeVerifier) {
    url.searchParams.set('code_challenge', codeChallenge(input.codeVerifier))
    url.searchParams.set('code_challenge_method', 'S256')
  }
  return url.toString()
}

interface TokenResponse {
  access_token?: string
  refresh_token?: string
  expires_in?: number | string
  token_type?: string
  scope?: string
  api_domain?: string
  error?: string
  error_description?: string
}

export function tokenUrlFor(spec: OAuth2Spec, credentials: Record<string, unknown> = {}): string {
  const regional = spec.regionalTokenServer
  if (!regional) return spec.tokenUrl
  const named = credentials[regional.param]
  if (typeof named !== 'string' || !named) return spec.tokenUrl
  let url: URL
  try {
    url = new URL(named)
  } catch {
    throw new Error(`The sign-in server ${named} is not a valid address`)
  }
  if (url.protocol !== 'https:' || !regional.allowedHosts.includes(url.hostname)) {
    throw new Error(`The sign-in server ${url.hostname} is not allowed for this connector`)
  }
  return `https://${url.hostname}${regional.path}`
}

async function tokenRequest(
  spec: OAuth2Spec,
  client: OAuthClient,
  params: Record<string, string>,
  tokenUrl: string = spec.tokenUrl
): Promise<TokenResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
  }
  const form = { ...params }
  if (spec.tokenAuth === 'basic') {
    headers.Authorization = `Basic ${Buffer.from(`${client.clientId}:${client.clientSecret}`).toString('base64')}`
  } else {
    form.client_id = client.clientId
    form.client_secret = client.clientSecret
  }
  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers,
    body: new URLSearchParams(form).toString(),
  })
  const text = await res.text()
  let body: TokenResponse
  try {
    body = JSON.parse(text) as TokenResponse
  } catch {
    throw new Error(`Token endpoint returned ${res.status}: ${text.slice(0, 200)}`)
  }
  if (!res.ok || body.error || !body.access_token) {
    throw new Error(body.error_description || body.error || `Token endpoint returned ${res.status}`)
  }
  return body
}

function toCredentials(body: TokenResponse, previous: OAuthCredentials): OAuthCredentials {
  const expiresIn = Number(body.expires_in)
  return {
    ...previous,
    accessToken: body.access_token as string,
    refreshToken: body.refresh_token ?? previous.refreshToken,
    expiresAt:
      Number.isFinite(expiresIn) && expiresIn > 0 ? Date.now() + expiresIn * 1000 : undefined,
    tokenType: body.token_type ?? previous.tokenType,
    scope: body.scope ?? previous.scope,
    ...((body.api_domain ?? previous.apiDomain) && {
      apiDomain: body.api_domain ?? previous.apiDomain,
    }),
  }
}

export async function exchangeCode(input: {
  spec: OAuth2Spec
  client: OAuthClient
  code: string
  redirectUri: string
  codeVerifier?: string
  state?: string
  previous?: OAuthCredentials
  callbackExtras?: Record<string, string>
}): Promise<OAuthCredentials> {
  const body = await tokenRequest(
    input.spec,
    input.client,
    {
      grant_type: 'authorization_code',
      code: input.code,
      redirect_uri: input.redirectUri,
      ...(input.codeVerifier && { code_verifier: input.codeVerifier }),
      ...(input.spec.stateOnExchange && input.state && { state: input.state }),
    },
    tokenUrlFor(input.spec, input.callbackExtras)
  )
  return toCredentials(body, {
    ...(input.previous ?? {}),
    accessToken: '',
    refreshToken: undefined,
    expiresAt: undefined,
    codeVerifier: undefined,
  })
}

export async function refreshToken(input: {
  spec: OAuth2Spec
  client: OAuthClient
  credentials: OAuthCredentials
}): Promise<OAuthCredentials> {
  if (!input.credentials.refreshToken) {
    throw new Error('No refresh token; reconnect the integration')
  }
  const body = await tokenRequest(
    input.spec,
    input.client,
    {
      grant_type: 'refresh_token',
      refresh_token: input.credentials.refreshToken,
    },
    tokenUrlFor(input.spec, input.credentials as unknown as Record<string, unknown>)
  )
  return toCredentials(body, input.credentials)
}

export function needsRefresh(credentials: OAuthCredentials): boolean {
  if (!credentials.accessToken) return true
  if (!credentials.expiresAt) return false
  return credentials.expiresAt - Date.now() < 60_000
}
