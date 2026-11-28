'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { AppError, NotFoundError } from '@/lib/errors'
import { Money } from '@/lib/money'
import { columnFromMoney } from '@/lib/money-prisma'

/**
 * Price lists: the terms a fleet or trade account buys on.
 *
 * See `prisma/schema.prisma` for why these are their own rows rather than
 * columns on Customer — twenty vehicles from one company are one agreement,
 * and changing it should be one edit rather than twenty.
 */

const itemSchema = z.object({
  inventoryPartId: z.string().min(1),
  /** Coerced from the form, then held exactly. Zero is legitimate. */
  unitPrice: z.coerce.number().min(0),
})

const priceListSchema = z.object({
  name: z.string().trim().min(1, 'Give the price list a name').max(120),
  partsDiscountPercent: z.coerce.number().min(0).max(100).default(0),
  /**
   * Null clears the override and returns the customer to the workshop's
   * hourly rate, which is a different thing from an override of zero — that
   * would mean labour is free.
   */
  laborRate: z.coerce.number().min(0).nullable().optional(),
  notes: z.string().trim().max(2000).optional(),
  items: z.array(itemSchema).default([]),
})

const updateSchema = priceListSchema.extend({ id: z.string().min(1) })

const READ = [{ action: PermissionAction.READ, subject: PermissionSubject.CUSTOMERS }]
const WRITE = [{ action: PermissionAction.UPDATE, subject: PermissionSubject.CUSTOMERS }]

export async function getPriceLists() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, (tx) =>
        tx.priceList.findMany({
          where: { organizationId },
          orderBy: { name: 'asc' },
          // Bounded rather than unbounded-because-small. The supplier list was
          // "small in principle" too, right up until an importer created four
          // hundred of them. A workshop with more agreements than this has a
          // different problem than this screen can solve.
          take: 200,
          // Counted rather than loaded: the items on a list are not needed to
          // render the list of lists.
          include: { _count: { select: { customers: true, items: true } } },
        })
      ),
    { requiredPermissions: READ }
  )
}

export async function getPriceList(priceListId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const list = await tx.priceList.findFirst({
          where: { id: priceListId, organizationId },
          include: {
            items: {
              include: {
                inventoryPart: {
                  select: { id: true, name: true, partNumber: true, sellPrice: true },
                },
              },
              orderBy: { inventoryPart: { name: 'asc' } },
            },
            customers: { select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 200 },
          },
        })
        if (!list) throw new NotFoundError('Price list not found')
        return list
      }),
    { requiredPermissions: READ }
  )
}

export async function createPriceList(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = priceListSchema.parse(input)
      return withTenant(organizationId, async (tx) => {
        const list = await tx.priceList.create({
          data: {
            organizationId,
            name: data.name,
            partsDiscountPercent: columnFromMoney(Money.fromNumber(data.partsDiscountPercent)),
            laborRate:
              data.laborRate == null ? null : columnFromMoney(Money.fromNumber(data.laborRate)),
            notes: data.notes || null,
            items: {
              create: data.items.map((item) => ({
                inventoryPartId: item.inventoryPartId,
                unitPrice: columnFromMoney(Money.fromNumber(item.unitPrice)),
              })),
            },
          },
          select: { id: true, name: true },
        })
        revalidatePath('/settings/price-lists')
        return list
      })
    },
    {
      requiredPermissions: WRITE,
      audit: ({ result }) => ({
        action: 'priceList.create',
        entity: 'PriceList',
        entityId: result.id,
        details: { key: 'priceList_create', params: { name: result.name } },
        metadata: { priceListId: result.id },
      }),
    }
  )
}

export async function updatePriceList(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = updateSchema.parse(input)
      return withTenant(organizationId, async (tx) => {
        const existing = await tx.priceList.findFirst({
          where: { id: data.id, organizationId },
          select: { id: true },
        })
        if (!existing) throw new NotFoundError('Price list not found')

        // Items are replaced wholesale rather than reconciled. They carry no
        // history of their own — an item is a price, not an event — so the
        // simpler operation is also the correct one, and it happens inside the
        // transaction so the list is never briefly priceless.
        await tx.priceListItem.deleteMany({ where: { priceListId: data.id } })

        const list = await tx.priceList.update({
          where: { id: data.id },
          data: {
            name: data.name,
            partsDiscountPercent: columnFromMoney(Money.fromNumber(data.partsDiscountPercent)),
            laborRate:
              data.laborRate == null ? null : columnFromMoney(Money.fromNumber(data.laborRate)),
            notes: data.notes || null,
            items: {
              create: data.items.map((item) => ({
                inventoryPartId: item.inventoryPartId,
                unitPrice: columnFromMoney(Money.fromNumber(item.unitPrice)),
              })),
            },
          },
          select: { id: true, name: true },
        })
        revalidatePath('/settings/price-lists')
        return list
      })
    },
    {
      requiredPermissions: WRITE,
      audit: ({ result }) => ({
        action: 'priceList.update',
        entity: 'PriceList',
        entityId: result.id,
        details: { key: 'priceList_update', params: { name: result.name } },
        metadata: { priceListId: result.id },
      }),
    }
  )
}

export async function deletePriceList(priceListId: string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const list = await tx.priceList.findFirst({
          where: { id: priceListId, organizationId },
          select: { id: true, name: true, _count: { select: { customers: true } } },
        })
        if (!list) throw new NotFoundError('Price list not found')

        // Deleting would silently move every customer on it back to normal
        // prices — the schema says SET NULL, which is right for a staff account
        // being removed and wrong for a pricing agreement being deleted by
        // accident. Refused with the count, so whoever asked can see the size
        // of what they were about to do.
        if (list._count.customers > 0) {
          throw new AppError(
            'CONFLICT',
            `${list._count.customers} customer(s) are on "${list.name}". ` +
              'Move them to another list, or off price lists entirely, before deleting it.'
          )
        }

        await tx.priceList.delete({ where: { id: list.id } })
        revalidatePath('/settings/price-lists')
        return { id: list.id, name: list.name }
      }),
    {
      requiredPermissions: WRITE,
      audit: ({ result }) => ({
        action: 'priceList.delete',
        entity: 'PriceList',
        entityId: result.id,
        details: { key: 'priceList_delete', params: { name: result.name } },
        metadata: { priceListId: result.id },
      }),
    }
  )
}

/** Put a customer on a list, or take them off it with `null`. */
export async function setCustomerPriceList(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const data = z
        .object({ customerId: z.string().min(1), priceListId: z.string().nullable() })
        .parse(input)

      return withTenant(organizationId, async (tx) => {
        const customer = await tx.customer.findFirst({
          where: { id: data.customerId, organizationId },
          select: { id: true, name: true },
        })
        if (!customer) throw new NotFoundError('Customer not found')

        // The list is checked against the same organisation rather than
        // trusted from the form: an id from another workshop would otherwise
        // attach that workshop's pricing to this customer.
        if (data.priceListId) {
          const list = await tx.priceList.findFirst({
            where: { id: data.priceListId, organizationId },
            select: { id: true },
          })
          if (!list) throw new NotFoundError('Price list not found')
        }

        await tx.customer.update({
          where: { id: customer.id },
          data: { priceListId: data.priceListId },
        })
        revalidatePath(`/customers/${customer.id}`)
        return { customerId: customer.id, customerName: customer.name }
      })
    },
    {
      requiredPermissions: WRITE,
      audit: ({ result }) => ({
        action: 'customer.priceList',
        entity: 'Customer',
        entityId: result.customerId,
        details: { key: 'customer_priceList', params: { name: result.customerName } },
        metadata: { customerId: result.customerId },
      }),
    }
  )
}
