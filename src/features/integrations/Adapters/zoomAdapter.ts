/**
 * Zoom Video Consultation Adapter
 *
 * Implements Zoom meeting creation and lifecycle management for WRMS Pro
 * remote consultations and vehicle handover video calls:
 * - OAuth 2.0 Web Server flow with PKCE and Basic Auth token exchange
 * - Creation of scheduled video consultations
 * - Customer-safe join link isolation (start_url protected)
 * - Meeting cancellation / deletion
 */

import {
  buildAuthorizationUrl,
  exchangeAuthorizationCode,
  refreshOAuthToken,
  type OAuthClientConfig,
  type TokenPayload,
} from '../Lib/oauthManager'

export const ZOOM_AUTH_CONFIG = {
  authorizeUrl: 'https://zoom.us/oauth/authorize',
  tokenUrl: 'https://zoom.us/oauth/token',
  scopes: [
    'meeting:write:meeting',
    'meeting:update:meeting',
    'meeting:delete:meeting',
    'meeting:read:meeting',
    'user:read:user',
  ],
  scopeSeparator: ' ',
  tokenAuthMethod: 'client_secret_basic' as const,
}

export interface ZoomMeetingOptions {
  topic: string
  startIso: string
  durationMinutes: number
  timezone?: string
  agenda?: string
  waitingRoom?: boolean
  joinBeforeHost?: boolean
}

export interface ZoomMeetingResult {
  meetingId: string
  joinUrl: string // Safe for customers
  startUrl: string // Protected host link; kept server-side
  password?: string
}

export function getZoomOAuthUrl(
  clientId: string,
  redirectUri: string,
  state: string,
  codeVerifier: string
): string {
  const config: OAuthClientConfig = {
    ...ZOOM_AUTH_CONFIG,
    clientId,
    clientSecret: '',
    redirectUri,
  }
  return buildAuthorizationUrl(config, state, codeVerifier)
}

export async function exchangeZoomCode(
  clientId: string,
  clientSecret: string,
  redirectUri: string,
  code: string,
  codeVerifier: string
): Promise<TokenPayload> {
  const config: OAuthClientConfig = {
    ...ZOOM_AUTH_CONFIG,
    clientId,
    clientSecret,
    redirectUri,
  }
  return exchangeAuthorizationCode(config, code, codeVerifier)
}

export async function refreshZoomToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string
): Promise<TokenPayload> {
  const config: OAuthClientConfig = {
    ...ZOOM_AUTH_CONFIG,
    clientId,
    clientSecret,
    redirectUri: '',
  }
  return refreshOAuthToken(config, refreshToken)
}

/**
 * Creates a scheduled Zoom meeting for a booking or vehicle consultation.
 *
 * NOTE: The returned `joinUrl` is safe to share with customers.
 * The `startUrl` contains the host token and must only be stored server-side.
 */
export async function createZoomMeeting(
  accessToken: string,
  options: ZoomMeetingOptions
): Promise<ZoomMeetingResult> {
  const body = {
    topic: options.topic,
    type: 2, // Scheduled meeting
    start_time: options.startIso,
    duration: options.durationMinutes,
    timezone: options.timezone || 'Australia/Sydney',
    agenda: options.agenda || 'WRMS Pro Workshop Consultation',
    settings: {
      host_video: true,
      participant_video: true,
      join_before_host: options.joinBeforeHost ?? true,
      waiting_room: options.waitingRoom ?? false,
      mute_upon_entry: true,
      audio: 'both',
      auto_recording: 'none',
    },
  }

  const res = await fetch('https://api.zoom.us/v2/users/me/meetings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(
      `Zoom API create meeting error (${res.status}): ${err.message || res.statusText}`
    )
  }

  const data = await res.json()
  return {
    meetingId: String(data.id),
    joinUrl: data.join_url,
    startUrl: data.start_url,
    password: data.password,
  }
}

/** Deletes a scheduled Zoom meeting. */
export async function deleteZoomMeeting(accessToken: string, meetingId: string): Promise<void> {
  const res = await fetch(`https://api.zoom.us/v2/meetings/${encodeURIComponent(meetingId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  })

  if (!res.ok && res.status !== 404) {
    throw new Error(`Zoom API delete meeting error (${res.status}): ${res.statusText}`)
  }
}
