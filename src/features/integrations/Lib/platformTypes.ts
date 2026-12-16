/**
 * Core contracts for WRMS Pro's Integrations Connectors Platform.
 * Adapted from TorqVoice (Elastic License 2.0).
 */

export type LogLevel = 'info' | 'warn' | 'error'

export type ConnectionStatus = 'pending' | 'active' | 'error' | 'disconnected'

export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'dead'

export interface OAuth2Spec {
  type: 'oauth2'
  authorizeUrl: string
  tokenUrl: string
  scopes: string[]
  tokenAuth?: 'basic' | 'post'
  scopeSeparator?: string
  authScheme?: string
  authorizeParams?: Record<string, string>
  stateOnExchange?: boolean
  pkce?: boolean
  platformEnv?: {
    clientId: string
    clientSecret: string
  }
  regionalTokenServer?: {
    param: string
    path: string
    allowedHosts: string[]
  }
}

export interface OAuthCredentials {
  accessToken: string
  refreshToken?: string
  expiresAt?: number
  tokenType?: string
  scope?: string
  apiDomain?: string
  codeVerifier?: string
  [key: string]: unknown
}

export interface ConnectorHttp {
  fetch: (url: string, init?: RequestInit) => Promise<Response>
  json: <T = unknown>(url: string, init?: RequestInit) => Promise<T>
}

export class ConnectorHttpError extends Error {
  readonly status: number
  readonly body: string
  readonly requestId: string | null

  constructor(status: number, body: string, requestId: string | null = null) {
    super(`Integration HTTP ${status}: ${body.slice(0, 200)}`)
    this.name = 'ConnectorHttpError'
    this.status = status
    this.body = body
    this.requestId = requestId
  }
}

export interface IntegrationJobOutcome {
  summary?: string
  rescheduleInSeconds?: number
}

export interface IntegrationJobContext {
  connectionId: string
  organizationId: string
  connectorId: string
  credentials: Record<string, unknown>
  settings: Record<string, unknown>
  http: ConnectorHttp
  log: (level: LogLevel, message: string, details?: Record<string, unknown>) => Promise<void>
}

export type IntegrationJobHandler = (
  ctx: IntegrationJobContext,
  payload: Record<string, unknown>
) => Promise<IntegrationJobOutcome | undefined>
