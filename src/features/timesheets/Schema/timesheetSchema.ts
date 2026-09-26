import { z } from 'zod'
import { isDayKey, isTimeOfDay, TIMESHEET_PRESETS } from '@/lib/timesheet-time'

/**
 * What the Timesheets page and its dialogs send.
 *
 * Dates and times arrive as the workshop-local strings the person typed --
 * `2026-09-25` and `07:30` -- never as instants. The browser does not know the
 * workshop's time zone (the owner may be abroad), so turning them into instants
 * is the server's job, in lib/timesheet-time.
 */

const dayKey = z.string().refine(isDayKey, 'Enter a valid date.')
const timeOfDay = z.string().refine(isTimeOfDay, 'Enter a time as HH:MM.')
/** Empty means "no end": the entry is, or stays, running. */
const optionalTimeOfDay = z.union([z.literal(''), timeOfDay])
const note = z.string().trim().max(1000, 'Keep the note under 1,000 characters.')

export const timesheetFilterSchema = z.object({
  preset: z.enum(TIMESHEET_PRESETS).optional(),
  from: dayKey.optional(),
  to: dayKey.optional(),
  technicianId: z.string().min(1).optional(),
})

export const createTimeEntrySchema = z.object({
  technicianId: z.string().min(1, 'Pick a technician.'),
  serviceRecordId: z.string().min(1, 'Pick a job.'),
  date: dayKey,
  startTime: timeOfDay,
  endTime: optionalTimeOfDay,
  note: note.optional(),
})

export const correctTimeEntrySchema = z.object({
  id: z.string().min(1),
  date: dayKey,
  startTime: timeOfDay,
  endTime: optionalTimeOfDay,
  note: note.optional(),
})

export const timeEntryIdSchema = z.object({ id: z.string().min(1) })

export const jobSearchSchema = z.object({ query: z.string().trim().max(100).optional() })

export type TimesheetFilter = z.infer<typeof timesheetFilterSchema>
export type CreateTimeEntryInput = z.infer<typeof createTimeEntrySchema>
export type CorrectTimeEntryInput = z.infer<typeof correctTimeEntrySchema>
