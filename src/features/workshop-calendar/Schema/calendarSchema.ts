import { z } from 'zod'
import { isDateKey, isTime } from '../Lib/calendar'

export const MAX_FEED_BYTES = 512 * 1024 // 512 KB
export const MAX_CLOSURES = 100
export const MAX_FEEDS = 10

const timeField = z
  .string()
  .trim()
  .refine(isTime, 'Must be a valid time in HH:mm format')
  .nullable()
  .optional()

export const closureInputSchema = z
  .object({
    id: z.string().optional(),
    name: z.string().trim().min(1, 'Give the closure a name').max(100),
    startDate: z.string().refine(isDateKey, 'Must be a valid date in YYYY-MM-DD format'),
    endDate: z.string().refine(isDateKey, 'Must be a valid date in YYYY-MM-DD format'),
    startTime: timeField,
    endTime: timeField,
    repeatsYearly: z.boolean().default(false),
  })
  .refine(
    (data) => data.startDate <= data.endDate,
    { message: 'End date must be on or after start date', path: ['endDate'] }
  )

export const absenceInputSchema = z
  .object({
    id: z.string().optional(),
    technicianId: z.string().min(1, 'Select a technician'),
    startDate: z.string().refine(isDateKey, 'Must be a valid date in YYYY-MM-DD format'),
    endDate: z.string().refine(isDateKey, 'Must be a valid date in YYYY-MM-DD format'),
    startTime: timeField,
    endTime: timeField,
    reason: z.enum(['holiday', 'sick', 'training', 'other']).default('holiday'),
    note: z.string().trim().max(300).nullable().optional(),
  })
  .refine(
    (data) => data.startDate <= data.endDate,
    { message: 'End date must be on or after start date', path: ['endDate'] }
  )

export const dayHoursSchema = z
  .object({
    open: z.boolean(),
    start: z.string().refine(isTime, 'Must be a valid time in HH:mm format'),
    end: z.string().refine(isTime, 'Must be a valid time in HH:mm format'),
  })
  .refine(
    (data) => !data.open || data.start < data.end,
    { message: 'Closing time must be after opening time', path: ['end'] }
  )

export const weekHoursSchema = z.array(dayHoursSchema).length(7)

export const holidayFeedSchema = z.object({
  url: z.string().url('Must be a valid URL starting with https://'),
  name: z.string().trim().max(100).optional(),
})

export type ClosureInput = z.infer<typeof closureInputSchema>
export type AbsenceInput = z.infer<typeof absenceInputSchema>
export type DayHoursInput = z.infer<typeof dayHoursSchema>
export type WeekHoursInput = z.infer<typeof weekHoursSchema>
export type HolidayFeedInput = z.infer<typeof holidayFeedSchema>
