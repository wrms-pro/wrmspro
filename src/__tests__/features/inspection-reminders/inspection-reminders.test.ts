import { describe, it, expect } from 'vitest'
import {
  calculateDueDate,
  isWithinAdvanceWindow,
  renderReminderMessage,
} from '@/features/inspection-reminders/Lib/reminderEngine'

describe('Inspection Reminders Engine', () => {
  it('calculates due date based on interval months', () => {
    const baseDate = new Date('2026-01-15T00:00:00Z')
    const due12Months = calculateDueDate(baseDate, 12)
    expect(due12Months.getUTCFullYear()).toBe(2027)
    expect(due12Months.getUTCMonth()).toBe(0) // January
    expect(due12Months.getUTCDate()).toBe(15)

    const due6Months = calculateDueDate(baseDate, 6)
    expect(due6Months.getUTCFullYear()).toBe(2026)
    expect(due6Months.getUTCMonth()).toBe(6) // July
  })

  it('determines if due date falls within advance window', () => {
    const now = new Date('2026-11-22T10:00:00Z')
    // Due in 7 days
    const dueIn7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
    // Due in 20 days
    const dueIn20Days = new Date(now.getTime() + 20 * 24 * 60 * 60 * 1000)
    // Past due by 2 days
    const pastDue2Days = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000)

    // Window: 14 days in advance
    expect(isWithinAdvanceWindow(dueIn7Days, 14, now)).toBe(true)
    expect(isWithinAdvanceWindow(dueIn20Days, 14, now)).toBe(false)
    expect(isWithinAdvanceWindow(pastDue2Days, 14, now)).toBe(false) // overdue is outside advance reminder window
  })

  it('renders reminder message replacing all variables cleanly', () => {
    const template =
      'Hi {customerName}, your {vehicleName} ({rego}) is due for safety check on {dueDate}. Book here: {bookingUrl} - {workshopName}'
    const context = {
      customerName: 'Sarah Connor',
      vehicleName: 'Toyota LandCruiser',
      rego: '1GHI890',
      dueDate: '15/12/2026',
      bookingUrl: 'https://app.wrmspro.com.au/b/xyz789',
      workshopName: 'Sydney 4WD Specialists',
    }

    const message = renderReminderMessage(template, context)
    expect(message).toBe(
      'Hi Sarah Connor, your Toyota LandCruiser (1GHI890) is due for safety check on 15/12/2026. Book here: https://app.wrmspro.com.au/b/xyz789 - Sydney 4WD Specialists'
    )
  })

  it('leaves unknown placeholder tokens intact without crashing', () => {
    const template = 'Hello {customerName}, custom info: {unknownToken}'
    const message = renderReminderMessage(template, { customerName: 'Mark' })
    expect(message).toBe('Hello Mark, custom info: {unknownToken}')
  })
})
