import { z } from 'zod'

export const equipmentStatusEnum = z.enum(['active', 'maintenance', 'retired'])
export type EquipmentStatus = z.infer<typeof equipmentStatusEnum>

export const createEquipmentSchema = z.object({
  name: z.string().trim().min(1, 'Equipment name is required').max(100),
  serialNumber: z.string().trim().max(100).optional().nullable(),
  modelNumber: z.string().trim().max(100).optional().nullable(),
  manufacturer: z.string().trim().max(100).optional().nullable(),
  status: equipmentStatusEnum.default('active'),
  serviceDueAt: z
    .string()
    .optional()
    .nullable()
    .transform((val) => (val ? new Date(val) : null)),
  lastServicedAt: z
    .string()
    .optional()
    .nullable()
    .transform((val) => (val ? new Date(val) : null)),
  notes: z.string().trim().max(2000).optional().nullable(),
})

export const updateEquipmentSchema = createEquipmentSchema.partial().extend({
  id: z.string().min(1, 'ID is required'),
})

export type CreateEquipmentInput = z.infer<typeof createEquipmentSchema>
export type UpdateEquipmentInput = z.infer<typeof updateEquipmentSchema>
