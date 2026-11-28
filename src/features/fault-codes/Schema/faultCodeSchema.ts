import { z } from 'zod'

export const dtcCodeRegex = /^[PCBU][0-3][0-9A-Fa-f]{3}$/

export const searchFaultCodeSchema = z.object({
  query: z.string().trim().max(100),
})

export const lookupFaultCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(dtcCodeRegex, 'Must be a valid 5-character OBD-II DTC (e.g. P0300, C0035, U0100)'),
})

export const attachFaultCodeSchema = z.object({
  vehicleId: z.string().min(1, 'Vehicle is required'),
  serviceRecordId: z.string().optional().nullable(),
  faultCode: z.string().trim().toUpperCase().regex(dtcCodeRegex, 'Invalid DTC code format'),
  faultStatus: z.enum(['stored', 'pending', 'permanent', 'history']).default('stored'),
  faultModule: z.string().trim().max(50).optional().nullable(),
  faultMeaning: z.string().trim().max(500).optional().nullable(),
  faultMeaningSource: z.string().trim().max(50).default('generic'),
  severity: z
    .enum([
      'minor',
      'needs_work',
      'immediate_attention',
      'urgent',
      'low',
      'medium',
      'high',
      'critical',
    ])
    .default('needs_work'),
  description: z.string().trim().min(1, 'Description is required').max(1000),
  notes: z.string().trim().max(2000).optional().nullable(),
})

export type AttachFaultCodeInput = z.infer<typeof attachFaultCodeSchema>
