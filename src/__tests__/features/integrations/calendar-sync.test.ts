import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
  getGoogleCalendarFreeBusy,
  getGoogleOAuthUrl,
  listGoogleCalendars,
  updateGoogleCalendarEvent,
} from '@/features/integrations/Adapters/googleCalendarAdapter'
import {
  createMicrosoftCalendarEvent,
  deleteMicrosoftCalendarEvent,
  getMicrosoftOAuthUrl,
  getMicrosoftSchedule,
  listMicrosoftCalendars,
  updateMicrosoftCalendarEvent,
} from '@/features/integrations/Adapters/microsoftCalendarAdapter'

describe('Calendar Integrations (Google Calendar & Microsoft 365)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  // 1. Google Calendar
  describe('Google Calendar Integration Adapter', () => {
    it('generates OAuth 2.0 URL with PKCE and narrow scopes', () => {
      const url = getGoogleOAuthUrl(
        'google-client-id.apps.googleusercontent.com',
        'https://app.wrmspro.com.au/api/integrations/oauth/google/callback',
        'test-state-nonce',
        'code-verifier-string-12345678901234567890'
      )
      expect(url).toContain('accounts.google.com/o/oauth2/v2/auth')
      expect(url).toContain('client_id=google-client-id')
      expect(url).toContain('code_challenge_method=S256')
      expect(url).toContain(
        'scope=openid+email+https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fcalendar.events'
      )
    })

    it('lists accessible calendars', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          items: [
            {
              id: 'primary',
              summary: 'Workshop Main Calendar',
              primary: true,
              timeZone: 'Australia/Sydney',
            },
            {
              id: 'cal-2',
              summary: 'Technician Bay 1',
              primary: false,
              timeZone: 'Australia/Sydney',
            },
          ],
        }),
      })
      vi.stubGlobal('fetch', mockFetch)

      const calendars = await listGoogleCalendars('test-token')
      expect(calendars).toHaveLength(2)
      expect(calendars[0]).toMatchObject({
        id: 'primary',
        summary: 'Workshop Main Calendar',
        primary: true,
      })
      expect(mockFetch).toHaveBeenCalledWith(
        'https://www.googleapis.com/calendar/v3/users/me/calendarList',
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
        })
      )
    })

    it('creates work order event with optional Google Meet link', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 'event-123',
          htmlLink: 'https://calendar.google.com/event?eid=123',
          conferenceData: {
            entryPoints: [{ entryPointType: 'video', uri: 'https://meet.google.com/abc-defg-hij' }],
          },
        }),
      })
      vi.stubGlobal('fetch', mockFetch)

      const result = await createGoogleCalendarEvent('test-token', 'primary', {
        summary: 'Brake Pad Replacement - Toyota Hilux',
        description: 'Customer: John Smith\nVehicle: Toyota Hilux (NSW123)\nWork Order #WO-1001',
        location: 'Bay 2, WRMS Workshop',
        startIso: '2026-11-25T09:00:00+11:00',
        endIso: '2026-11-25T11:00:00+11:00',
        addGoogleMeet: true,
      })

      expect(result).toEqual({
        eventId: 'event-123',
        htmlLink: 'https://calendar.google.com/event?eid=123',
        meetUrl: 'https://meet.google.com/abc-defg-hij',
      })
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/calendars/primary/events?conferenceDataVersion=1'),
        expect.objectContaining({ method: 'POST' })
      )
    })

    it('queries free/busy availability to prevent technician scheduling conflicts', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          calendars: {
            'bay1@wrmspro.com.au': {
              busy: [
                { start: '2026-11-25T09:00:00Z', end: '2026-11-25T10:30:00Z' },
                { start: '2026-11-25T13:00:00Z', end: '2026-11-25T15:00:00Z' },
              ],
            },
          },
        }),
      })
      vi.stubGlobal('fetch', mockFetch)

      const busySlots = await getGoogleCalendarFreeBusy(
        'test-token',
        'bay1@wrmspro.com.au',
        '2026-11-25T00:00:00Z',
        '2026-11-25T23:59:59Z'
      )

      expect(busySlots).toHaveLength(2)
      expect(busySlots[0]).toEqual({ start: '2026-11-25T09:00:00Z', end: '2026-11-25T10:30:00Z' })
    })

    it('updates and deletes calendar events', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: 'event-123', htmlLink: 'https://cal.google.com/eid' }),
      })
      vi.stubGlobal('fetch', mockFetch)

      const updateRes = await updateGoogleCalendarEvent('test-token', 'primary', 'event-123', {
        summary: 'Updated Summary',
      })
      expect(updateRes.eventId).toBe('event-123')

      await deleteGoogleCalendarEvent('test-token', 'primary', 'event-123')
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/calendars/primary/events/event-123'),
        expect.objectContaining({ method: 'DELETE' })
      )
    })
  })

  // 2. Microsoft 365 Calendar (Outlook)
  describe('Microsoft 365 Calendar Integration Adapter', () => {
    it('generates Microsoft Entra ID authorization URL', () => {
      const url = getMicrosoftOAuthUrl(
        'ms-client-id-123',
        'https://app.wrmspro.com.au/api/integrations/oauth/microsoft/callback',
        'ms-state-nonce',
        'ms-verifier'
      )
      expect(url).toContain('login.microsoftonline.com/common/oauth2/v2.0/authorize')
      expect(url).toContain('client_id=ms-client-id-123')
      expect(url).toContain('scope=openid+email+offline_access+User.Read+Calendars.ReadWrite')
    })

    it('lists Microsoft 365 calendars', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          value: [
            { id: 'cal-default', name: 'Calendar', canEdit: true, isDefaultCalendar: true },
            { id: 'cal-bay', name: 'Bay 1 Schedule', canEdit: true, isDefaultCalendar: false },
          ],
        }),
      })
      vi.stubGlobal('fetch', mockFetch)

      const calendars = await listMicrosoftCalendars('ms-token')
      expect(calendars).toHaveLength(2)
      expect(calendars[0].name).toBe('Calendar')
      expect(calendars[0].isDefaultCalendar).toBe(true)
    })

    it('creates Microsoft 365 event with optional Teams meeting', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 'ms-evt-99',
          webLink: 'https://outlook.office365.com/calendar/item/99',
          onlineMeeting: { joinUrl: 'https://teams.microsoft.com/l/meetup-join/99' },
        }),
      })
      vi.stubGlobal('fetch', mockFetch)

      const result = await createMicrosoftCalendarEvent('ms-token', null, {
        subject: 'Service & Roadworthy Inspection - Ford Ranger',
        bodyText: 'Customer: Sarah Jenkins\nRego: QLD456',
        startIso: '2026-11-26T10:00:00Z',
        endIso: '2026-11-26T12:00:00Z',
        addTeamsMeeting: true,
      })

      expect(result).toEqual({
        eventId: 'ms-evt-99',
        webLink: 'https://outlook.office365.com/calendar/item/99',
        teamsUrl: 'https://teams.microsoft.com/l/meetup-join/99',
      })
      expect(mockFetch).toHaveBeenCalledWith(
        'https://graph.microsoft.com/v1.0/me/events',
        expect.objectContaining({ method: 'POST' })
      )
    })

    it('queries Microsoft user schedule free/busy slots', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          value: [
            {
              scheduleId: 'tech@wrmspro.com.au',
              scheduleItems: [
                {
                  start: { dateTime: '2026-11-26T08:00:00' },
                  end: { dateTime: '2026-11-26T10:00:00' },
                  status: 'busy',
                },
              ],
            },
          ],
        }),
      })
      vi.stubGlobal('fetch', mockFetch)

      const schedules = await getMicrosoftSchedule(
        'ms-token',
        ['tech@wrmspro.com.au'],
        '2026-11-26T00:00:00Z',
        '2026-11-26T23:59:59Z'
      )

      expect(schedules).toHaveLength(1)
      expect(schedules[0].busySlots).toHaveLength(1)
      expect(schedules[0].busySlots[0].status).toBe('busy')
    })

    it('updates and deletes Microsoft calendar events', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: 'ms-evt-99', webLink: 'https://outlook.com' }),
      })
      vi.stubGlobal('fetch', mockFetch)

      const updated = await updateMicrosoftCalendarEvent('ms-token', 'ms-evt-99', {
        subject: 'Rescheduled Service',
      })
      expect(updated.eventId).toBe('ms-evt-99')

      await deleteMicrosoftCalendarEvent('ms-token', 'ms-evt-99')
      expect(mockFetch).toHaveBeenCalledWith(
        'https://graph.microsoft.com/v1.0/me/events/ms-evt-99',
        expect.objectContaining({ method: 'DELETE' })
      )
    })
  })
})
