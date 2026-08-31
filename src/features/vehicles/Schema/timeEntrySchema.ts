import { z } from 'zod'
import { TIME_ENTRY_END_REASONS } from '@/lib/labour-time'

/**
 * Starting and stopping a clock.
 *
 * `technicianId` is optional and normally omitted: a mechanic clocking on to
 * their own job is the ordinary case, and the technician is resolved from the
 * signed-in user. It is accepted so that someone on the front desk can start
 * or stop a clock for a technician who is under a car -- which is what happens
 * in a workshop, and pretending otherwise would mean the clock is wrong for
 * exactly the people it exists to measure.
 */
export const clockInSchema = z.object({
  serviceRecordId: z.string().min(1),
  technicianId: z.string().min(1).optional(),
})

export const clockOutSchema = z.object({
  timeEntryId: z.string().min(1),
  reason: z.enum(TIME_ENTRY_END_REASONS),
  /**
   * What to bill, when it differs from what was worked: goodwill, warranty, a
   * trainee taking twice as long. Omitted means bill the time worked.
   *
   * Capped at a week so a typo cannot put a five-figure labour line on an
   * invoice. Zero is meaningful and allowed -- it is how work is written off.
   */
  billableMinutes: z.number().int().min(0).max(10_080).optional(),
  note: z.string().max(1000).optional(),
})

export type ClockInInput = z.infer<typeof clockInSchema>
export type ClockOutInput = z.infer<typeof clockOutSchema>
