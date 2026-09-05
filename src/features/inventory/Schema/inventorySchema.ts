import { z } from 'zod'

export const createInventoryPartSchema = z.object({
  name: z.string().min(1, 'Part name is required'),
  partNumber: z.string().optional(),
  barcode: z.string().optional(),
  description: z.string().optional(),
  category: z.string().optional(),
  quantity: z.coerce.number().min(0, 'Quantity must be 0 or more').default(0),
  minQuantity: z.coerce.number().min(0, 'Min quantity must be 0 or more').default(0),
  unit: z.string().max(20).optional(),
  unitCost: z.coerce.number().min(0, 'Unit cost must be 0 or more').default(0),
  sellPrice: z.coerce.number().min(0, 'Sell price must be 0 or more').default(0),
  /// FK to Supplier row. Null = no supplier linked.
  supplierId: z.string().optional().nullable(),
  gallery: z
    .array(
      z.object({
        id: z.string().optional(),
        url: z.string(),
        fileName: z.string().optional(),
        description: z.string().optional(),
        sortOrder: z.number().int().default(0),
      })
    )
    .optional()
    .default([]),
  location: z.string().optional(),
})

/**
 * Editing a part cannot change what is on the shelf.
 *
 * `quantity` is omitted deliberately, and it used to be here. This schema was
 * `createInventoryPartSchema.partial()`, so it accepted a quantity, and
 * `updateInventoryPart` spread it straight into the column -- no
 * `StockMovement`, no delta, no reason, no actor. Every later `quantityAfter`
 * in the ledger was then a balance the history could not account for, which is
 * the exact defect `adjustInventoryStock` was fixed for; the fix was applied to
 * one of the two paths.
 *
 * It was not an endpoint-only risk either. `InventoryPartForm` sends
 * `quantity` on every save, from a `defaultValue` captured when the dialog
 * opened -- so fixing a typo in a description re-applied a stock figure that
 * could be minutes stale, silently undoing whatever had been consumed since.
 *
 * Opening stock still belongs on create. Afterwards, stock moves through
 * `adjustInventoryStock`, which takes a *delta* rather than an absolute: a
 * concurrent consumption survives a correction entered from a stale screen,
 * where an absolute set would erase it.
 *
 * `minQuantity` stays. It is the reorder point -- a setting about the part, not
 * a count of it.
 */
export const updateInventoryPartSchema = createInventoryPartSchema
  .partial()
  .omit({ quantity: true })
  .extend({
    id: z.string(),
  })

export const adjustStockSchema = z.object({
  id: z.string(),
  adjustment: z.number(),
})

export type CreateInventoryPartInput = z.infer<typeof createInventoryPartSchema>
export type UpdateInventoryPartInput = z.infer<typeof updateInventoryPartSchema>
