import { z } from 'zod'

export const createVehicleSchema = z.object({
  make: z.string().min(1, 'Make is required'),
  model: z.string().min(1, 'Model is required'),
  // No later than the current year. Checked per call rather than with
  // .max(), which fixed the bound when the module loaded and would drift in a
  // long-running server.
  year: z.coerce
    .number()
    .int('Year must be a whole number')
    .min(1900, 'Year must be after 1900')
    .refine((y) => y <= new Date().getFullYear(), 'Year cannot be in the future'),
  vin: z.string().optional(),
  licensePlate: z.string().optional(),
  color: z.string().optional(),
  mileage: z.coerce.number().min(0).default(0),
  fuelType: z.string().optional(),
  transmission: z.string().optional(),
  engineSize: z.string().optional(),
  engineCode: z.string().optional(),
  purchaseDate: z.string().optional(),
  purchasePrice: z.coerce.number().optional(),
  imageUrl: z.string().optional(),
  customerId: z.string().optional(),
})

export const updateVehicleSchema = createVehicleSchema.partial().extend({
  id: z.string(),
})

export type CreateVehicleInput = z.infer<typeof createVehicleSchema>
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>
