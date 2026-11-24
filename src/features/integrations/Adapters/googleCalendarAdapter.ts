/**
 * Google Calendar Integration Adapter
 *
 * Implements two-way synchronization between WRMS Pro work orders / bookings
 * and Google Calendar:
 * - Scoped OAuth 2.0 Web Server flow with PKCE
 * - Calendar listing and selection
 * - Event push (create, update, cancel/delete)
 * - Free/busy querying for technician scheduling
 */

import {
  buildAuthorizationUrl,
  exchangeAuthorizationCode,
  refreshOAuthToken,
  type OAuthClientConfig,
  type TokenPayload,
} from '../Lib/oauthManager'

export const GOOGLE_AUTH_CONFIG = {
  authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  scopes: [
    'openid',
    'email',
    'https://www.googleapis.com/auth/calendar.events',
    'https://www.googleapis.com/auth/calendar.readonly',
  ],
  scopeSeparator: ' ',
  additionalAuthorizeParams: {
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
  },
}

export interface GoogleCalendarEventInput {
  summary: string
  description?: string
  location?: string
  startIso: string
  endIso: string
  timeZone?: string
  attendeeEmail?: string
  addGoogleMeet?: boolean
}

export interface GoogleCalendarItem {
  id: string
  summary: string
  description?: string
  primary?: boolean
  timeZone?: string
}

export interface FreeBusySlot {
  start: string
  end: string
}

export function getGoogleOAuthUrl(
  clientId: string,
  redirectUri: string,
  state: string,
  codeVerifier: string
): string {
  const config: OAuthClientConfig = {
    ...GOOGLE_AUTH_CONFIG,
    clientId,
    clientSecret: '',
    redirectUri,
  }
  return buildAuthorizationUrl(config, state, codeVerifier)
}

export async function exchangeGoogleCode(
  clientId: string,
  clientSecret: string,
  redirectUri: string,
  code: string,
  codeVerifier: string
): Promise<TokenPayload> {
  const config: OAuthClientConfig = {
    ...GOOGLE_AUTH_CONFIG,
    clientId,
    clientSecret,
    redirectUri,
  }
  return exchangeAuthorizationCode(config, code, codeVerifier)
}

export async function refreshGoogleToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string
): Promise<TokenPayload> {
  const config: OAuthClientConfig = {
    ...GOOGLE_AUTH_CONFIG,
    clientId,
    clientSecret,
    redirectUri: '',
  }
  return refreshOAuthToken(config, refreshToken)
}

/** Lists the Google calendars accessible with this token. */
export async function listGoogleCalendars(accessToken: string): Promise<GoogleCalendarItem[]> {
  const res = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  })
  if (!res.ok) throw new Error(`Google Calendar API list error: ${res.statusText}`)
  const data = await res.json()
  return (data.items || []).map((item: any) => ({
    id: item.id,
    summary: item.summary,
    description: item.description,
    primary: Boolean(item.primary),
    timeZone: item.timeZone,
  }))
}

/** Creates a work order event in Google Calendar. */
export async function createGoogleCalendarEvent(
  accessToken: string,
  calendarId: string,
  event: GoogleCalendarEventInput
): Promise<{ eventId: string; htmlLink?: string; meetUrl?: string }> {
  const timeZone = event.timeZone || 'Australia/Sydney'
  const body: Record<string, any> = {
    summary: event.summary,
    description: event.description,
    location: event.location,
    start: { dateTime: event.startIso, timeZone },
    end: { dateTime: event.endIso, timeZone },
  }

  if (event.attendeeEmail) {
    body.attendees = [{ email: event.attendeeEmail }]
  }

  if (event.addGoogleMeet) {
    body.conferenceData = {
      createRequest: {
        requestId: `wrms-${Date.now()}`,
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    }
  }

  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events${
    event.addGoogleMeet ? '?conferenceDataVersion=1' : ''
  }`

  const res = await fetch(url, {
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
    throw new Error(`Google Calendar create event failed: ${err.error?.message || res.statusText}`)
  }

  const data = await res.json()
  const meetUrl = data.conferenceData?.entryPoints?.find(
    (ep: any) => ep.entryPointType === 'video'
  )?.uri

  return {
    eventId: data.id,
    htmlLink: data.htmlLink,
    meetUrl,
  }
}

/** Updates an existing work order event in Google Calendar. */
export async function updateGoogleCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  event: Partial<GoogleCalendarEventInput>
): Promise<{ eventId: string; htmlLink?: string }> {
  const body: Record<string, any> = {}
  if (event.summary) body.summary = event.summary
  if (event.description !== undefined) body.description = event.description
  if (event.location !== undefined) body.location = event.location
  if (event.startIso)
    body.start = { dateTime: event.startIso, timeZone: event.timeZone || 'Australia/Sydney' }
  if (event.endIso)
    body.end = { dateTime: event.endIso, timeZone: event.timeZone || 'Australia/Sydney' }

  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(`Google Calendar update event failed: ${err.error?.message || res.statusText}`)
  }

  const data = await res.json()
  return { eventId: data.id, htmlLink: data.htmlLink }
}

/** Deletes a calendar event. */
export async function deleteGoogleCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string
): Promise<void> {
  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`
  const res = await fetch(url, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok && res.status !== 404) {
    throw new Error(`Google Calendar delete event failed: ${res.statusText}`)
  }
}

/** Queries busy intervals to verify technician availability and avoid double-booking. */
export async function getGoogleCalendarFreeBusy(
  accessToken: string,
  calendarId: string,
  timeMinIso: string,
  timeMaxIso: string
): Promise<FreeBusySlot[]> {
  const res = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      timeMin: timeMinIso,
      timeMax: timeMaxIso,
      items: [{ id: calendarId }],
    }),
  })

  if (!res.ok) {
    throw new Error(`Google Calendar free/busy query failed: ${res.statusText}`)
  }

  const data = await res.json()
  const busySlots = data.calendars?.[calendarId]?.busy || []
  return busySlots.map((slot: any) => ({
    start: slot.start,
    end: slot.end,
  }))
}
