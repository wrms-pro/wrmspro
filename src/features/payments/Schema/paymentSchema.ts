import { z } from 'zod'

export const createPaymentSchema = z.object({
  serviceRecordId: z.string(),
  amount: z.coerce.number().min(0.01, 'Amount must be greater than 0'),
  date: z.string().default(() => new Date().toISOString()),
  method: z.enum(['cash', 'card', 'transfer', 'other']).default('other'),
  note: z.string().optional(),
})

export type CreatePaymentInput = z.infer<typeof createPaymentSchema>

/** "Accept less": settle an invoice for what the customer actually paid. */
export const acceptLessSchema = z.object({
  serviceRecordId: z.string(),
  /** Final settled invoice total including any payments already taken. */
  amount: z.coerce.number().min(0.01, 'Amount must be greater than 0'),
  date: z.string().default(() => new Date().toISOString()),
  method: z.enum(['cash', 'card', 'transfer', 'other']).default('other'),
  note: z.string().optional(),
})

export type AcceptLessInput = z.infer<typeof acceptLessSchema>
