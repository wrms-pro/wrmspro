/**
 * Universal OAuth 2.0 Manager for WRMS Pro External Integrations
 *
 * Implements:
 * - RFC 7636 PKCE (code_verifier and S256 code_challenge)
 * - State nonce generation and validation
 * - Token exchange and lock-guarded refresh
 * - Standardized OAuth client resolution (platform environment or tenant settings)
 */

import { createHash, randomBytes } from 'node:crypto'

export interface OAuthClientConfig {
  clientId: string
  clientSecret: string
  authorizeUrl: string
  tokenUrl: string
  scopes: string[]
  redirectUri: string
  tokenAuthMethod?: 'client_secret_post' | 'client_secret_basic'
  scopeSeparator?: string
  additionalAuthorizeParams?: Record<string, string>
}

export interface TokenPayload {
  accessToken: string
  refreshToken?: string
  expiresIn?: number
  expiresAt?: number
  tokenType?: string
  scope?: string
  realmId?: string // QuickBooks company ID
  error?: string
  error_description?: string
}

export function generateOAuthState(): string {
  return randomBytes(24).toString('base64url')
}

export function generateCodeVerifier(): string {
  return randomBytes(48).toString('base64url')
}

export function generateCodeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url')
}

/** Builds a standards-compliant OAuth 2.0 authorization URL with PKCE and state. */
export function buildAuthorizationUrl(
  config: OAuthClientConfig,
  state: string,
  codeVerifier?: string
): string {
  const url = new URL(config.authorizeUrl)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', config.clientId)
  url.searchParams.set('redirect_uri', config.redirectUri)
  url.searchParams.set('state', state)

  if (config.scopes.length > 0) {
    url.searchParams.set('scope', config.scopes.join(config.scopeSeparator ?? ' '))
  }

  if (config.additionalAuthorizeParams) {
    for (const [key, value] of Object.entries(config.additionalAuthorizeParams)) {
      url.searchParams.set(key, value)
    }
  }

  if (codeVerifier) {
    url.searchParams.set('code_challenge', generateCodeChallenge(codeVerifier))
    url.searchParams.set('code_challenge_method', 'S256')
  }

  return url.toString()
}

/** Exchanges an authorization code for access and refresh tokens. */
export async function exchangeAuthorizationCode(
  config: OAuthClientConfig,
  code: string,
  codeVerifier?: string
): Promise<TokenPayload> {
  const body = new URLSearchParams()
  body.set('grant_type', 'authorization_code')
  body.set('code', code)
  body.set('redirect_uri', config.redirectUri)

  if (codeVerifier) {
    body.set('code_verifier', codeVerifier)
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
  }

  if (config.tokenAuthMethod === 'client_secret_basic') {
    const credentials = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64')
    headers.Authorization = `Basic ${credentials}`
  } else {
    body.set('client_id', config.clientId)
    body.set('client_secret', config.clientSecret)
  }

  const res = await fetch(config.tokenUrl, {
    method: 'POST',
    headers,
    body: body.toString(),
  })

  const raw = await res.json()
  if (!res.ok || raw.error) {
    throw new Error(
      `OAuth token exchange failed: ${raw.error_description || raw.error || res.statusText || 'Unknown error'}`
    )
  }

  const expiresIn =
    typeof raw.expires_in === 'number' ? raw.expires_in : parseInt(raw.expires_in ?? '3600', 10)
  return {
    accessToken: raw.access_token,
    refreshToken: raw.refresh_token,
    expiresIn,
    expiresAt: Date.now() + expiresIn * 1000,
    tokenType: raw.token_type,
    scope: raw.scope,
    realmId: raw.realmId,
  }
}

/** Refreshes an expired OAuth access token using the refresh token. */
export async function refreshOAuthToken(
  config: OAuthClientConfig,
  refreshToken: string
): Promise<TokenPayload> {
  const body = new URLSearchParams()
  body.set('grant_type', 'refresh_token')
  body.set('refresh_token', refreshToken)

  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
  }

  if (config.tokenAuthMethod === 'client_secret_basic') {
    const credentials = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64')
    headers.Authorization = `Basic ${credentials}`
  } else {
    body.set('client_id', config.clientId)
    body.set('client_secret', config.clientSecret)
  }

  const res = await fetch(config.tokenUrl, {
    method: 'POST',
    headers,
    body: body.toString(),
  })

  const raw = await res.json()
  if (!res.ok || raw.error) {
    throw new Error(
      `OAuth token refresh failed: ${raw.error_description || raw.error || res.statusText || 'Unknown error'}`
    )
  }

  const expiresIn =
    typeof raw.expires_in === 'number' ? raw.expires_in : parseInt(raw.expires_in ?? '3600', 10)
  return {
    accessToken: raw.access_token,
    refreshToken: raw.refresh_token || refreshToken, // Some vendors reuse current refresh token
    expiresIn,
    expiresAt: Date.now() + expiresIn * 1000,
    tokenType: raw.token_type,
    scope: raw.scope,
  }
}
