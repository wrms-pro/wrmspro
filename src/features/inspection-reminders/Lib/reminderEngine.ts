/**
 * Inspection & Registration Reminder Calculation Engine
 */

export interface DueVehicleReminder {
  vehicleId: string
  vehicleName: string
  rego: string | null
  customerId: string | null
  customerName: string | null
  customerPhone: string | null
  customerEmail: string | null
  lastInspectionDate: Date | null
  dueDate: Date
  daysUntilDue: number
}

/**
 * Calculates due date given a base date and interval in months.
 */
export function calculateDueDate(baseDate: Date, intervalMonths: number): Date {
  const d = new Date(baseDate)
  d.setMonth(d.getMonth() + intervalMonths)
  return d
}

/**
 * Checks if a vehicle is within the advance reminder window.
 */
export function isWithinAdvanceWindow(
  dueDate: Date,
  advanceDays: number,
  asOf = new Date()
): boolean {
  const timeDiff = dueDate.getTime() - asOf.getTime()
  const daysDiff = Math.ceil(timeDiff / (1000 * 60 * 60 * 24))
  return daysDiff <= advanceDays && daysDiff >= 0
}

/**
 * Renders reminder message template with vehicle and workshop details.
 */
export function renderReminderMessage(
  template: string,
  variables: {
    customerName: string
    vehicleName: string
    rego: string
    dueDate: string
    bookingUrl: string
    workshopName: string
  }
): string {
  let msg = template
  msg = msg.replace(/\{customerName\}/g, variables.customerName)
  msg = msg.replace(/\{vehicleName\}/g, variables.vehicleName)
  msg = msg.replace(/\{rego\}/g, variables.rego)
  msg = msg.replace(/\{dueDate\}/g, variables.dueDate)
  msg = msg.replace(/\{bookingUrl\}/g, variables.bookingUrl)
  msg = msg.replace(/\{workshopName\}/g, variables.workshopName)
  return msg
}
