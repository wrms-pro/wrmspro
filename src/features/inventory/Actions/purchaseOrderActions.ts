'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { z } from 'zod'
import { Money } from '@/lib/money'
import { columnFromMoney, moneyFromColumn } from '@/lib/money-prisma'
import { revalidatePath } from 'next/cache'

/**
 * Ceilings on a purchase-order line.
 *
 * `quantity`, `unitCost` and `lineTotal` are all Decimal(19,4), so a line
 * total above ~1e15 is not merely implausible -- it overflows the column and
 * the insert fails with a numeric-overflow the operator cannot act on. These
 * caps sit well below that and are checked here, where the message can name
 * the field, rather than surfacing as a database error.
 *
 * They are deliberately generous: a workshop really can order a 250,000 unit
 * engine, and a validator that argues with a real order is worse than none.
 */
const MAX_QUANTITY = 1_000_000
const MAX_UNIT_COST = 10_000_000

const poLineSchema = z.object({
  id: z.string().optional(),
  description: z.string().min(1).max(500),
  quantity: z.coerce
    .number()
    .min(0.0001, 'Quantity must be greater than zero')
    .max(MAX_QUANTITY, `Quantity must be ${MAX_QUANTITY.toLocaleString('en-US')} or less`),
  unitCost: z.coerce
    .number()
    .min(0, 'Unit cost cannot be negative')
    .max(MAX_UNIT_COST, `Unit cost must be ${MAX_UNIT_COST.toLocaleString('en-US')} or less`),
  inventoryPartId: z.string().optional().nullable(),
})

const createPurchaseOrderSchema = z.object({
  supplierId: z.string().min(1),
  notes: z.string().optional(),
  expectedAt: z.coerce.date().optional().nullable(),
  lines: z.array(poLineSchema).min(1),
})

const updatePurchaseOrderSchema = z.object({
  purchaseOrderId: z.string().min(1),
  supplierId: z.string().min(1),
  notes: z.string().optional(),
  expectedAt: z.coerce.date().optional().nullable(),
  lines: z.array(poLineSchema).min(1),
})

const receiveGoodsSchema = z.object({
  purchaseOrderId: z.string(),
  lines: z.array(z.object({ lineId: z.string(), receivedQty: z.coerce.number().min(0) })),
})

/**
 * What one line costs: quantity times unit cost, rounded once.
 *
 * Money rather than a JS multiply, because `quantity` is fractional down to
 * four places -- 0.25 of a litre of oil at 18.99 is 4.7475, and a double
 * carries that as 4.747499999999999. Ten lines of that is a purchase order
 * whose total disagrees with the sum of what is printed on it.
 */
function lineTotal(line: { quantity: number; unitCost: number }): Money {
  return Money.fromNumber(line.unitCost).multiply(line.quantity)
}

/**
 * Purchase orders carry no tax of their own yet: a supplier invoice is
 * reconciled against the order, and the tax on it is the supplier's figure
 * rather than one derived here. Kept as an explicit zero so the column and the
 * intent stay visible, rather than being absent and later mistaken for a bug.
 */
function calcTotals(lines: { quantity: number; unitCost: number }[]) {
  // Summed as Money from the start. Reducing with `+` and wrapping the result
  // afterwards does not help -- the error has already entered by then.
  const subtotal = lines.reduce((sum, line) => sum.add(lineTotal(line)), Money.zero())
  return { subtotal, taxAmount: Money.zero(), totalAmount: subtotal }
}

/**
 * Purchase orders accumulate for as long as a workshop buys anything, so the
 * list is paged. It shipped unpaged and was recorded as debt in
 * `check:query-bounds`; the page that reads it now exists, so the debt is paid
 * rather than carried.
 */
const PO_PAGE_SIZE = 50

export async function getPurchaseOrders(params?: {
  status?: string
  supplierId?: string
  page?: number
}) {
  return withAuth(
    async ({ organizationId }) => {
      return withTenant(organizationId, async (tx) => {
        const where: Record<string, unknown> = { organizationId }
        if (params?.status) where.status = params.status
        if (params?.supplierId) where.supplierId = params.supplierId
        const page = Math.max(1, params?.page ?? 1)
        const [orders, total] = await Promise.all([
          tx.purchaseOrder.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * PO_PAGE_SIZE,
            take: PO_PAGE_SIZE,
            include: {
              supplier: { select: { id: true, name: true } },
              _count: { select: { lines: true } },
            },
          }),
          tx.purchaseOrder.count({ where }),
        ])
        return { orders, total, page, pageSize: PO_PAGE_SIZE }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.PURCHASING },
      ],
    }
  )
}

export async function getPurchaseOrder(poId: string) {
  return withAuth(
    async ({ organizationId }) => {
      return withTenant(organizationId, async (tx) => {
        const po = await tx.purchaseOrder.findFirst({
          where: { id: poId, organizationId },
          include: {
            supplier: true,
            lines: {
              include: { inventoryPart: { select: { id: true, name: true, partNumber: true } } },
            },
          },
        })
        if (!po) throw new Error('Purchase order not found')
        return po
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.PURCHASING },
      ],
    }
  )
}

export async function createPurchaseOrder(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = createPurchaseOrderSchema.parse(input)
      const totals = calcTotals(data.lines)
      const po = await withTenant(organizationId, async (tx) => {
        const supplier = await tx.supplier.findFirst({
          where: { id: data.supplierId, organizationId },
        })
        if (!supplier) throw new Error('Supplier not found')
        return tx.purchaseOrder.create({
          data: {
            supplierId: data.supplierId,
            organizationId,
            notes: data.notes || undefined,
            expectedAt: data.expectedAt ?? undefined,
            status: 'draft',
            subtotal: columnFromMoney(totals.subtotal),
            taxAmount: columnFromMoney(totals.taxAmount),
            totalAmount: columnFromMoney(totals.totalAmount),
            lines: {
              create: data.lines.map((l) => ({
                description: l.description,
                quantity: l.quantity,
                unitCost: columnFromMoney(Money.fromNumber(l.unitCost)),
                lineTotal: columnFromMoney(lineTotal(l)),
                inventoryPartId: l.inventoryPartId ?? undefined,
              })),
            },
          },
        })
      })
      revalidatePath('/inventory/purchase-orders')
      return po
    },
    {
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.PURCHASING },
      ],
      audit: ({ result }) => ({
        action: 'purchaseOrder.create',
        entity: 'PurchaseOrder',
        entityId: result.id,
        details: { key: 'po_create', params: { id: result.id } },
        metadata: { purchaseOrderId: result.id },
      }),
    }
  )
}

/**
 * Correct a draft purchase order.
 *
 * Draft only, and the restriction is the point rather than caution. Once an
 * order is sent the supplier holds a copy, and editing ours silently makes the
 * two disagree with no record that they ever did. Once goods are received the
 * quantities are what the receipt was reconciled against, and moving them
 * leaves stock that no longer matches any order. Both cases want a new order or
 * a cancellation, not an edit.
 *
 * Lines are reconciled by id: one that carries an id is updated, one without is
 * new, and an existing line the caller did not send back is removed. That is
 * what the optional `id` on `poLineSchema` is for.
 */
export async function updatePurchaseOrder(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = updatePurchaseOrderSchema.parse(input)
      const totals = calcTotals(data.lines)

      return withTenant(organizationId, async (tx) => {
        const po = await tx.purchaseOrder.findFirst({
          where: { id: data.purchaseOrderId, organizationId },
          include: { lines: { select: { id: true, receivedQty: true } } },
        })
        if (!po) throw new Error('Purchase order not found')
        if (po.status !== 'draft') {
          throw new Error(
            `Only draft purchase orders can be edited; this one is ${po.status}. ` +
              'Cancel it and raise a new order, or receive against it as it stands.'
          )
        }

        // Belt and braces. A draft cannot have been received, so this should be
        // unreachable -- but the alternative to checking is deleting a line
        // whose quantity stock has already been moved against.
        const received = po.lines.find((l) => !moneyFromColumn(l.receivedQty).isZero())
        if (received) {
          throw new Error('This order has goods booked against it and cannot be edited.')
        }

        const supplier = await tx.supplier.findFirst({
          where: { id: data.supplierId, organizationId },
          select: { id: true },
        })
        if (!supplier) throw new Error('Supplier not found')

        const keeping = new Set(data.lines.map((l) => l.id).filter(Boolean) as string[])
        const removing = po.lines.filter((l) => !keeping.has(l.id)).map((l) => l.id)
        if (removing.length > 0) {
          await tx.purchaseOrderLine.deleteMany({ where: { id: { in: removing } } })
        }

        for (const l of data.lines) {
          const values = {
            description: l.description,
            quantity: l.quantity,
            unitCost: columnFromMoney(Money.fromNumber(l.unitCost)),
            lineTotal: columnFromMoney(lineTotal(l)),
            inventoryPartId: l.inventoryPartId ?? null,
          }
          if (l.id && po.lines.some((existing) => existing.id === l.id)) {
            await tx.purchaseOrderLine.update({ where: { id: l.id }, data: values })
          } else {
            // An id the caller invented, or none at all: either way this is a
            // new line and the database picks its id.
            await tx.purchaseOrderLine.create({
              data: { ...values, purchaseOrderId: po.id },
            })
          }
        }

        await tx.purchaseOrder.update({
          where: { id: po.id },
          data: {
            supplierId: data.supplierId,
            notes: data.notes || null,
            expectedAt: data.expectedAt ?? null,
            subtotal: columnFromMoney(totals.subtotal),
            taxAmount: columnFromMoney(totals.taxAmount),
            totalAmount: columnFromMoney(totals.totalAmount),
          },
        })

        revalidatePath('/inventory/purchase-orders')
        return { purchaseOrderId: po.id, lineCount: data.lines.length }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.PURCHASING },
      ],
      audit: ({ result }) => ({
        action: 'purchaseOrder.update',
        entity: 'PurchaseOrder',
        entityId: result.purchaseOrderId,
        details: { key: 'po_update', params: { id: result.purchaseOrderId } },
        metadata: { purchaseOrderId: result.purchaseOrderId, lineCount: result.lineCount },
      }),
    }
  )
}

export async function sendPurchaseOrder(poId: string) {
  return withAuth(
    async ({ organizationId }) => {
      return withTenant(organizationId, async (tx) => {
        const po = await tx.purchaseOrder.findFirst({
          where: { id: poId, organizationId },
          select: { status: true },
        })
        if (!po) throw new Error('Purchase order not found')
        if (po.status !== 'draft') throw new Error('Only draft purchase orders can be sent')
        await tx.purchaseOrder.update({
          where: { id: poId },
          data: { status: 'sent', orderedAt: new Date() },
        })
        revalidatePath('/inventory/purchase-orders')
        return { purchaseOrderId: poId }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.APPROVE, subject: PermissionSubject.PURCHASING },
      ],
      audit: ({ result }) => ({
        action: 'purchaseOrder.send',
        entity: 'PurchaseOrder',
        entityId: result.purchaseOrderId,
        details: { key: 'po_send', params: { id: result.purchaseOrderId } },
        metadata: { purchaseOrderId: result.purchaseOrderId },
      }),
    }
  )
}

export async function receiveGoods(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = receiveGoodsSchema.parse(input)
      return withTenant(organizationId, async (tx) => {
        const po = await tx.purchaseOrder.findFirst({
          where: { id: data.purchaseOrderId, organizationId },
          include: { lines: true },
        })
        if (!po) throw new Error('Purchase order not found')
        if (po.status === 'cancelled') throw new Error('Cannot receive goods for a cancelled order')
        if (po.status === 'received') throw new Error('This order has already been fully received')

        for (const receipt of data.lines) {
          const line = po.lines.find((l) => l.id === receipt.lineId)
          if (!line || receipt.receivedQty <= 0) continue

          // Receiving more than was ordered would raise stock by the excess and
          // leave no trace of why. Compared as exact decimals, because the
          // columns are DECIMAL(19,4) and fractional quantities are ordinary
          // here -- 0.1 already received plus 0.2 arriving against an order of
          // 0.3 is a legitimate exact fill, and in doubles it is 0.30000000000
          // 000004, which a float comparison rejects.
          const ordered = moneyFromColumn(line.quantity)
          const already = moneyFromColumn(line.receivedQty)
          const arriving = Money.fromNumber(receipt.receivedQty)
          if (already.add(arriving).greaterThan(ordered)) {
            throw new Error(
              `Cannot receive ${arriving.toString(4)} against "${line.description}": ` +
                `${ordered.toString(4)} were ordered and ${already.toString(4)} already arrived. ` +
                'Change the order line first if the supplier sent more.'
            )
          }

          await tx.purchaseOrderLine.update({
            where: { id: receipt.lineId },
            // Incremented by Postgres rather than computed here and written
            // back, so the arithmetic is exact and two receipts racing cannot
            // each read the same starting figure.
            data: { receivedQty: { increment: receipt.receivedQty } },
          })
          if (line.inventoryPartId && receipt.receivedQty > 0) {
            const updatedPart = await tx.inventoryPart.update({
              where: { id: line.inventoryPartId },
              data: { quantity: { increment: receipt.receivedQty } },
              select: { quantity: true },
            })
            await tx.stockMovement.create({
              data: {
                inventoryPartId: line.inventoryPartId,
                delta: receipt.receivedQty,
                quantityAfter: updatedPart.quantity,
                reason: 'purchase_order_receipt',
                note: 'PO ' + (po.poNumber ?? po.id),
                organizationId,
              },
            })
          }
        }

        const updatedLines = await tx.purchaseOrderLine.findMany({
          where: { purchaseOrderId: po.id },
        })
        // Exact comparisons again: "fully received" decides whether the order
        // closes, and a line short by 1e-13 would hold it open forever.
        const allReceived = updatedLines.every((l) =>
          moneyFromColumn(l.receivedQty).greaterThanOrEqual(moneyFromColumn(l.quantity))
        )
        const anyReceived = updatedLines.some((l) => !moneyFromColumn(l.receivedQty).isZero())
        const newStatus = allReceived ? 'received' : anyReceived ? 'partial' : po.status
        await tx.purchaseOrder.update({
          where: { id: po.id },
          data: { status: newStatus, receivedAt: allReceived ? new Date() : undefined },
        })
        revalidatePath('/inventory/purchase-orders')
        return { purchaseOrderId: po.id, status: newStatus }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.PURCHASING },
      ],
      audit: ({ result }) => ({
        action: 'purchaseOrder.receiveGoods',
        entity: 'PurchaseOrder',
        entityId: result.purchaseOrderId,
        details: { key: 'po_receive', params: { id: result.purchaseOrderId } },
        metadata: { purchaseOrderId: result.purchaseOrderId },
      }),
    }
  )
}

export async function cancelPurchaseOrder(poId: string) {
  return withAuth(
    async ({ organizationId }) => {
      return withTenant(organizationId, async (tx) => {
        const po = await tx.purchaseOrder.findFirst({
          where: { id: poId, organizationId },
          select: { status: true },
        })
        if (!po) throw new Error('Purchase order not found')
        if (po.status === 'received') throw new Error('Cannot cancel a fully received order')
        await tx.purchaseOrder.update({ where: { id: poId }, data: { status: 'cancelled' } })
        revalidatePath('/inventory/purchase-orders')
        return { purchaseOrderId: poId }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.DELETE, subject: PermissionSubject.PURCHASING },
      ],
      audit: ({ result }) => ({
        action: 'purchaseOrder.cancel',
        entity: 'PurchaseOrder',
        entityId: result.purchaseOrderId,
        details: { key: 'po_cancel', params: { id: result.purchaseOrderId } },
        metadata: { purchaseOrderId: result.purchaseOrderId },
      }),
    }
  )
}
