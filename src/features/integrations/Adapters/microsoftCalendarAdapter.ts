/**
 * Microsoft 365 Calendar (Outlook) Integration Adapter
 *
 * Implements two-way synchronization via Microsoft Graph API v1.0:
 * - Scoped OAuth 2.0 Web Server flow with PKCE (Entra ID common endpoint)
 * - Microsoft Graph event push (create, update, delete)
 * - Microsoft Teams meeting integration option
 * - Free/busy schedule query via /me/calendar/getSchedule
 */

import {
  buildAuthorizationUrl,
  exchangeAuthorizationCode,
  refreshOAuthToken,
  type OAuthClientConfig,
  type TokenPayload,
} from '../Lib/oauthManager'

export const MICROSOFT_AUTH_CONFIG = {
  authorizeUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
  tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
  scopes: ['openid', 'email', 'offline_access', 'User.Read', 'Calendars.ReadWrite'],
  scopeSeparator: ' ',
  additionalAuthorizeParams: {
    response_mode: 'query',
    prompt: 'select_account',
  },
}

export interface MicrosoftCalendarEventInput {
  subject: string
  bodyText?: string
  locationName?: string
  startIso: string
  endIso: string
  timeZone?: string
  attendeeEmail?: string
  addTeamsMeeting?: boolean
}

export interface MicrosoftCalendarItem {
  id: string
  name: string
  canEdit: boolean
  isDefaultCalendar: boolean
}

export function getMicrosoftOAuthUrl(
  clientId: string,
  redirectUri: string,
  state: string,
  codeVerifier: string
): string {
  const config: OAuthClientConfig = {
    ...MICROSOFT_AUTH_CONFIG,
    clientId,
    clientSecret: '',
    redirectUri,
  }
  return buildAuthorizationUrl(config, state, codeVerifier)
}

export async function exchangeMicrosoftCode(
  clientId: string,
  clientSecret: string,
  redirectUri: string,
  code: string,
  codeVerifier: string
): Promise<TokenPayload> {
  const config: OAuthClientConfig = {
    ...MICROSOFT_AUTH_CONFIG,
    clientId,
    clientSecret,
    redirectUri,
  }
  return exchangeAuthorizationCode(config, code, codeVerifier)
}

export async function refreshMicrosoftToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string
): Promise<TokenPayload> {
  const config: OAuthClientConfig = {
    ...MICROSOFT_AUTH_CONFIG,
    clientId,
    clientSecret,
    redirectUri: '',
  }
  return refreshOAuthToken(config, refreshToken)
}

/** Lists the user's calendars in Microsoft 365. */
export async function listMicrosoftCalendars(
  accessToken: string
): Promise<MicrosoftCalendarItem[]> {
  const res = await fetch(
    'https://graph.microsoft.com/v1.0/me/calendars?$select=id,name,canEdit,isDefaultCalendar',
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    }
  )
  if (!res.ok) throw new Error(`Microsoft Graph API calendar list failed: ${res.statusText}`)
  const data = await res.json()
  return (data.value || []).map((cal: any) => ({
    id: cal.id,
    name: cal.name,
    canEdit: Boolean(cal.canEdit),
    isDefaultCalendar: Boolean(cal.isDefaultCalendar),
  }))
}

/** Creates a work order event in Microsoft 365 Outlook calendar. */
export async function createMicrosoftCalendarEvent(
  accessToken: string,
  calendarId: string | null,
  event: MicrosoftCalendarEventInput
): Promise<{ eventId: string; webLink?: string; teamsUrl?: string }> {
  const timeZone = event.timeZone || 'AUS Eastern Standard Time'
  const body: Record<string, any> = {
    subject: event.subject,
    body: {
      contentType: 'text',
      content: event.bodyText || '',
    },
    start: {
      dateTime: event.startIso.replace('Z', ''),
      timeZone,
    },
    end: {
      dateTime: event.endIso.replace('Z', ''),
      timeZone,
    },
  }

  if (event.locationName) {
    body.location = { displayName: event.locationName }
  }

  if (event.attendeeEmail) {
    body.attendees = [
      {
        emailAddress: { address: event.attendeeEmail },
        type: 'required',
      },
    ]
  }

  if (event.addTeamsMeeting) {
    body.isOnlineMeeting = true
    body.onlineMeetingProvider = 'teamsForBusiness'
  }

  const endpoint = calendarId
    ? `https://graph.microsoft.com/v1.0/me/calendars/${encodeURIComponent(calendarId)}/events`
    : 'https://graph.microsoft.com/v1.0/me/events'

  const res = await fetch(endpoint, {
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
    throw new Error(`Microsoft 365 create event failed: ${err.error?.message || res.statusText}`)
  }

  const data = await res.json()
  return {
    eventId: data.id,
    webLink: data.webLink,
    teamsUrl: data.onlineMeeting?.joinUrl,
  }
}

/** Updates an existing Microsoft calendar event. */
export async function updateMicrosoftCalendarEvent(
  accessToken: string,
  eventId: string,
  event: Partial<MicrosoftCalendarEventInput>
): Promise<{ eventId: string; webLink?: string }> {
  const body: Record<string, any> = {}
  if (event.subject) body.subject = event.subject
  if (event.bodyText !== undefined) body.body = { contentType: 'text', content: event.bodyText }
  if (event.locationName !== undefined) body.location = { displayName: event.locationName }
  if (event.startIso) {
    body.start = {
      dateTime: event.startIso.replace('Z', ''),
      timeZone: event.timeZone || 'AUS Eastern Standard Time',
    }
  }
  if (event.endIso) {
    body.end = {
      dateTime: event.endIso.replace('Z', ''),
      timeZone: event.timeZone || 'AUS Eastern Standard Time',
    }
  }

  const res = await fetch(
    `https://graph.microsoft.com/v1.0/me/events/${encodeURIComponent(eventId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    }
  )

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(`Microsoft 365 update event failed: ${err.error?.message || res.statusText}`)
  }

  const data = await res.json()
  return { eventId: data.id, webLink: data.webLink }
}

/** Deletes a Microsoft calendar event. */
export async function deleteMicrosoftCalendarEvent(
  accessToken: string,
  eventId: string
): Promise<void> {
  const res = await fetch(
    `https://graph.microsoft.com/v1.0/me/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  )
  if (!res.ok && res.status !== 404) {
    throw new Error(`Microsoft 365 delete event failed: ${res.statusText}`)
  }
}

/** Queries Microsoft 365 user free/busy availability. */
export async function getMicrosoftSchedule(
  accessToken: string,
  userEmails: string[],
  startIso: string,
  endIso: string
): Promise<
  Array<{ user: string; busySlots: Array<{ start: string; end: string; status: string }> }>
> {
  const res = await fetch('https://graph.microsoft.com/v1.0/me/calendar/getSchedule', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      schedules: userEmails,
      startTime: { dateTime: startIso.replace('Z', ''), timeZone: 'AUS Eastern Standard Time' },
      endTime: { dateTime: endIso.replace('Z', ''), timeZone: 'AUS Eastern Standard Time' },
      availabilityViewInterval: 60,
    }),
  })

  if (!res.ok) {
    throw new Error(`Microsoft 365 getSchedule failed: ${res.statusText}`)
  }

  const data = await res.json()
  return (data.value || []).map((sched: any) => ({
    user: sched.scheduleId,
    busySlots: (sched.scheduleItems || []).map((item: any) => ({
      start: item.start?.dateTime,
      end: item.end?.dateTime,
      status: item.status,
    })),
  }))
}
