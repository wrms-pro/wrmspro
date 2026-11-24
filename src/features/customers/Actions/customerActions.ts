'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { z } from 'zod'
import { createCustomerSchema, updateCustomerSchema } from '../Schema/customerSchema'
import { revalidatePath } from 'next/cache'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { getFeatures, FeatureGatedError, requireActiveSubscription } from '@/lib/features'
import { createDraftServiceRecord } from '@/features/vehicles/Actions/createDraftServiceRecord'
import { claimWhatsappMessagesForCustomer } from '@/lib/whatsapp'
import { nextCustomerNumber } from '@/features/customers/Lib/customerNumber'
import { ConflictError } from '@/lib/errors'
import { normalisePhone } from '@/lib/field-validation'
import { logger } from '@/lib/logger'

const log = logger.child({ component: 'customers' })

type DuplicateMatch = {
  id: string
  name: string
  customerNumber: string | null
  field: 'email' | 'phone'
}

/**
 * Look for a customer who is probably the same person.
 *
 * Only the customer *number* was unique before this, so the same human could
 * be entered any number of times and the records would quietly diverge --
 * two service histories, two balances, and no way to tell which is current.
 *
 * Email is compared exactly (the schema lower-cases it). Phone is compared on
 * digits only, because "+61 412 345 678", "0412 345 678" and "(04) 1234 5678"
 * are one number to a human and three strings to Postgres.
 *
 * This reports rather than forbids. Two people at one address genuinely do
 * share a landline, and a fleet's vehicles genuinely do share a billing
 * address, so the operator is told what already exists and may proceed --
 * see `allowDuplicate`. Silently refusing would send them to a support queue.
 */
async function findDuplicateCustomer(
  tx: { $queryRaw: <T>(q: TemplateStringsArray, ...v: unknown[]) => Promise<T> },
  organizationId: string,
  email: string | null,
  phone: string | null,
  excludeId?: string
): Promise<DuplicateMatch | null> {
  const digits = normalisePhone(phone)
  if (!email && !digits) return null

  const rows = await tx.$queryRaw<
    { id: string; name: string; customerNumber: string | null; matchedEmail: boolean }[]
  >`
    SELECT id, name, "customerNumber",
           (${email}::text IS NOT NULL AND lower(email) = ${email}::text) AS "matchedEmail"
      FROM "customers"
     WHERE "organizationId" = ${organizationId}
       AND (${excludeId}::text IS NULL OR id <> ${excludeId}::text)
       AND (
             (${email}::text IS NOT NULL AND lower(email) = ${email}::text)
          OR (${digits}::text <> '' AND regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') = ${digits}::text)
           )
     LIMIT 1
  `
  const hit = rows[0]
  if (!hit) return null
  return {
    id: hit.id,
    name: hit.name,
    customerNumber: hit.customerNumber,
    field: hit.matchedEmail ? 'email' : 'phone',
  }
}

function duplicateMessage(match: DuplicateMatch): string {
  const label = match.customerNumber ? `${match.name} (#${match.customerNumber})` : match.name
  const what = match.field === 'email' ? 'email address' : 'phone number'
  return `A customer with this ${what} already exists: ${label}. Open that record, or choose "Create anyway" to add a separate one.`
}

export async function getCustomer(customerId: string) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const customer = await withTenant(organizationId, (tx) =>
        tx.customer.findFirst({
          where: { id: customerId, organizationId },
          include: {
            vehicles: {
              where: { isArchived: false },
              include: {
                _count: { select: { serviceRecords: true } },
              },
              orderBy: { updatedAt: 'desc' },
            },
            serviceRequests: {
              include: {
                vehicle: { select: { id: true, make: true, model: true, year: true } },
              },
              orderBy: { createdAt: 'desc' },
            },
          },
        })
      )

      // Missing or foreign-org customer yields null rather than an error: the
      // page renders its not-found state, and this also runs during the
      // post-delete re-render of the customer route.
      return customer
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.CUSTOMERS },
      ],
    }
  )
}

export async function createCustomer(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) => {
      await requireActiveSubscription(organizationId, 'add new customers')
      const features = await getFeatures(organizationId)
      const { allowDuplicate, ...data } = createCustomerSchema
        .extend({ allowDuplicate: z.boolean().optional() })
        .parse(input)

      const customer = await withTenant(organizationId, async (tx) => {
        const count = await tx.customer.count({ where: { organizationId } })
        if (count >= features.maxCustomers) {
          throw new FeatureGatedError(
            'maxCustomers',
            'Customer limit reached. Upgrade your plan to add more customers.'
          )
        }

        if (!allowDuplicate) {
          const match = await findDuplicateCustomer(
            tx,
            organizationId,
            data.email?.trim().toLowerCase() || null,
            data.phone || null
          )
          if (match) throw new ConflictError(duplicateMessage(match))
        }

        // Auto-assign the next sequential number when none was provided; the
        // per-org unique index guards against races and manual duplicates.
        let customerNumber = data.customerNumber?.trim() || null
        if (!customerNumber) {
          customerNumber = await nextCustomerNumber(organizationId, tx)
        }

        try {
          const created = await tx.customer.create({
            data: {
              ...data,
              customerNumber,
              email: data.email || null,
              userId,
              organizationId,
            },
          })
          return created
        } catch (err: unknown) {
          if (err && typeof err === 'object' && (err as { code?: string }).code === 'P2002') {
            throw new Error('Customer number is already in use')
          }
          throw err
        }
      })

      // Outside the transaction on purpose: claiming the WhatsApp thread is a
      // convenience, and a failure there must not roll back the customer the
      // operator just created.
      await claimWhatsappMessagesForCustomer(organizationId, customer.id, customer.phone)

      revalidatePath('/customers')
      return customer
    },
    {
      requireSubscription: true,
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.CUSTOMERS },
      ],
      audit: ({ result }) => ({
        action: 'customer.create',
        entity: 'Customer',
        entityId: result.id,
        details: { key: 'customer_create', params: { name: result.name } },
        metadata: { customerId: result.id },
      }),
    }
  )
}

export async function updateCustomer(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const { id, ...data } = updateCustomerSchema.parse(input)
      let result
      try {
        result = await withTenant(organizationId, (tx) =>
          tx.customer.updateMany({
            where: { id, organizationId },
            data: {
              ...data,
              customerNumber:
                data.customerNumber !== undefined ? data.customerNumber.trim() || null : undefined,
              email: data.email || null,
              company: data.company || null,
              phone: data.phone || null,
              address: data.address || null,
            },
          })
        )
      } catch (err: unknown) {
        if (err && typeof err === 'object' && (err as { code?: string }).code === 'P2002') {
          throw new Error('Customer number is already in use')
        }
        throw err
      }
      if (result.count === 0) throw new Error('Customer not found')
      if (data.phone) await claimWhatsappMessagesForCustomer(organizationId, id, data.phone)
      revalidatePath('/customers')
      revalidatePath(`/customers/${id}`)
      return { id }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.CUSTOMERS },
      ],
      audit: ({ result }) => ({
        action: 'customer.update',
        entity: 'Customer',
        entityId: result.id,
        details: { key: 'customer_update', params: { id: result.id } },
        metadata: { customerId: result.id },
      }),
    }
  )
}

export async function deleteCustomer(customerId: string) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const result = await withTenant(organizationId, (tx) =>
        tx.customer.deleteMany({ where: { id: customerId, organizationId } })
      )
      if (result.count === 0) throw new Error('Customer not found')
      revalidatePath('/customers')
      return { customerId }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.DELETE, subject: PermissionSubject.CUSTOMERS },
      ],
      audit: ({ result }) => ({
        action: 'customer.delete',
        entity: 'Customer',
        entityId: result.customerId,
        details: { key: 'customer_delete', params: { id: result.customerId } },
        metadata: { customerId: result.customerId },
      }),
    }
  )
}

export async function deleteCustomers(customerIds: string[]) {
  return withAuth(
    async ({ userId, organizationId }) => {
      if (customerIds.length === 0) throw new Error('No customers selected')
      const result = await withTenant(organizationId, (tx) =>
        tx.customer.deleteMany({
          where: { id: { in: customerIds }, organizationId },
        })
      )
      revalidatePath('/customers')
      return { deleted: result.count, customerIds }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.DELETE, subject: PermissionSubject.CUSTOMERS },
      ],
      // Deleting one customer is audited; deleting fifty at once was not.
      audit: ({ result }) => ({
        action: 'customer.delete',
        entity: 'Customer',
        details: { key: 'customer_delete', params: { id: `${result.deleted} customers` } },
        metadata: { deleted: result.deleted, customerIds: result.customerIds },
      }),
    }
  )
}

/**
 * Assigns sequential numbers to every customer that has none, oldest first,
 * continuing after the highest existing numeric number (min 1001). Customers
 * that already have a number — auto or manual — are never touched.
 */
export async function backfillCustomerNumbers() {
  return withAuth(
    async ({ organizationId }) => {
      // One transaction for the whole backfill, where it was two before: the
      // highest existing number was read outside the writes that consume it,
      // so a create landing in between could take a number this run then
      // assigned to somebody else. The per-org unique index caught that, as a
      // failed request rather than a duplicate -- now it cannot arise.
      const unnumbered = await withTenant(
        organizationId,
        async (tx) => {
          const [firstNumber, pending] = [
            await nextCustomerNumber(organizationId, tx),
            await tx.customer.findMany({
              where: { organizationId, customerNumber: null },
              select: { id: true },
              orderBy: { createdAt: 'asc' },
            }),
          ]

          let next = Number(firstNumber)
          // Sequential rather than a batch: inside an interactive transaction
          // the statements share one connection, so there is nothing to gain
          // from issuing them together and Prisma warns against it.
          for (const customer of pending) {
            await tx.customer.update({
              where: { id: customer.id },
              data: { customerNumber: String(next++) },
            })
          }
          return pending
        },
        // A workshop with thousands of unnumbered customers is doing this once,
        // and it is one statement per customer.
        { timeout: 120_000 }
      )

      revalidatePath('/customers')
      revalidatePath('/settings/invoice')
      return { assigned: unnumbered.length }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.CUSTOMERS },
      ],
      audit: ({ result }) => ({
        action: 'customer.backfillNumbers',
        entity: 'Customer',
        details: { key: 'customer_backfillNumbers', params: { count: result.assigned } },
        metadata: { assigned: result.assigned },
      }),
    }
  )
}

export async function getCustomersPaginated(params: {
  page?: number
  pageSize?: number
  search?: string
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const page = params.page || 1
      const pageSize = params.pageSize || 20
      const skip = (page - 1) * pageSize

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const where: any = { organizationId }

      if (params.search) {
        const words = params.search.trim().split(/\s+/).filter(Boolean)
        if (words.length > 1) {
          where.AND = words.map((word: string) => ({
            OR: [
              { name: { contains: word, mode: 'insensitive' } },
              { email: { contains: word, mode: 'insensitive' } },
              { phone: { contains: word, mode: 'insensitive' } },
              { company: { contains: word, mode: 'insensitive' } },
              { customerNumber: { contains: word, mode: 'insensitive' } },
            ],
          }))
        } else {
          where.OR = [
            { name: { contains: params.search, mode: 'insensitive' } },
            { email: { contains: params.search, mode: 'insensitive' } },
            { phone: { contains: params.search, mode: 'insensitive' } },
            { company: { contains: params.search, mode: 'insensitive' } },
            { customerNumber: { contains: params.search, mode: 'insensitive' } },
          ]
        }
      }

      const [customers, total] = await withTenant(organizationId, async (tx) => [
        await tx.customer.findMany({
          where,
          include: {
            _count: { select: { vehicles: true } },
          },
          orderBy: (() => {
            const dir = params.sortOrder || 'desc'
            const nullable = { sort: dir, nulls: 'last' } as const
            switch (params.sortBy) {
              case 'number':
                return { customerNumber: { sort: dir, nulls: 'last' as const } }
              case 'name':
                return { name: dir }
              case 'company':
                return { company: nullable }
              case 'phone':
                return { phone: nullable }
              case 'email':
                return { email: nullable }
              case 'vehicles':
                return { vehicles: { _count: dir } }
              default:
                return { updatedAt: 'desc' as const }
            }
          })(),
          skip,
          take: pageSize,
        }),
        // In the same transaction as the page above: read separately, the count
        // can describe a different set of rows from the one being shown.
        await tx.customer.count({ where }),
      ])

      return {
        customers,
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.CUSTOMERS },
      ],
    }
  )
}

/**
 * Pending booking requests from the customer portal, newest first.
 *
 * These are customers asking for work. Until now they only reached the shop
 * as an alert on the way in and a tab on one customer's page, so a missed
 * alert meant a request nobody was looking for. The dashboard needs them in
 * one place, which is what this feeds.
 */
export async function getPendingServiceRequests(limit = 5) {
  return withAuth(
    async ({ organizationId }) => {
      return withTenant(organizationId, (tx) =>
        tx.serviceRequest.findMany({
          where: { organizationId, status: 'pending' },
          select: {
            id: true,
            description: true,
            preferredDate: true,
            createdAt: true,
            customer: { select: { id: true, name: true } },
            vehicle: {
              select: { id: true, make: true, model: true, year: true, licensePlate: true },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: limit,
        })
      )
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.CUSTOMERS },
      ],
    }
  )
}

export async function updateServiceRequest(
  requestId: string,
  data: { status?: string; adminNotes?: string }
) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const result = await withTenant(organizationId, (tx) =>
        tx.serviceRequest.updateMany({
          where: { id: requestId, organizationId },
          data,
        })
      )
      if (result.count === 0) throw new Error('Service request not found')
      revalidatePath('/customers')
      return { id: requestId }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.CUSTOMERS },
      ],
    }
  )
}

export async function createWorkOrderFromRequest(requestId: string) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const request = await withTenant(organizationId, (tx) =>
        tx.serviceRequest.findFirst({
          where: { id: requestId, organizationId },
          include: { vehicle: { select: { id: true } } },
        })
      )
      if (!request) throw new Error('Service request not found')

      // Claim the request before building anything from it. Testing the status
      // and then setting it are two statements, and two people converting the
      // same request -- or one person double-clicking -- both passed the test
      // and both got a work order, each consuming an invoice number. Moving the
      // condition into the WHERE clause lets Postgres pick one winner.
      //
      // Deliberately not a transaction around the whole thing: creating the
      // draft retries on a duplicate invoice number, and a constraint violation
      // inside a transaction aborts it, so the retry could not work there. Each
      // query below therefore declares the tenant for itself rather than
      // sharing one enclosing withTenant -- which would put the retry back
      // inside a transaction without anyone noticing.
      const claimed = await withTenant(organizationId, (tx) =>
        tx.serviceRequest.updateMany({
          where: { id: requestId, organizationId, status: { not: 'converted' } },
          data: { status: 'converted' },
        })
      )
      if (claimed.count === 0) {
        throw new Error('Work order already created for this request')
      }

      const vehicleId = request.vehicleId
      const serviceDate = request.preferredDate ?? undefined

      let record: { id: string }
      try {
        const result = await createDraftServiceRecord(vehicleId, serviceDate)
        if (!result.success || !result.data) {
          throw new Error(result.error ?? 'Failed to create work order')
        }
        record = result.data
      } catch (err) {
        // Give the request back, so a transient failure does not leave it
        // marked converted with nothing to show for it. Best effort: if this
        // fails too the request needs a human, which is still better than two
        // work orders and two invoices.
        await withTenant(organizationId, (tx) =>
          tx.serviceRequest.updateMany({
            where: { id: requestId, organizationId },
            data: { status: request.status },
          })
        ).catch((revertError) => {
          log.error('Could not release a service request after a failed conversion', {
            requestId,
            organizationId,
            err: revertError,
          })
        })
        throw err
      }

      const truncatedTitle =
        request.description.length > 60
          ? request.description.slice(0, 57) + '...'
          : request.description

      await withTenant(organizationId, (tx) =>
        tx.serviceRecord.update({
          where: { id: record.id },
          data: {
            title: truncatedTitle,
            description: request.description,
          },
        })
      )

      // The status is already set by the claim above; this records which
      // work order the request became.
      const existingNotes = request.adminNotes ? `${request.adminNotes}\n` : ''
      await withTenant(organizationId, (tx) =>
        tx.serviceRequest.update({
          where: { id: requestId },
          data: { adminNotes: `${existingNotes}Work Order: ${record.id}` },
        })
      )

      revalidatePath('/customers')
      return { vehicleId, serviceRecordId: record.id }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.CUSTOMERS },
      ],
    }
  )
}

const importCustomerRowSchema = z.object({
  name: z.string().min(1),
  email: z.string().email().optional().or(z.literal('')),
  phone: z.string().optional(),
  company: z.string().optional(),
  address: z.string().optional(),
})

export async function checkDuplicateCustomers(
  rows: { name: string; email?: string; phone?: string }[]
) {
  return withAuth(
    async ({ organizationId }) => {
      const existing = await withTenant(organizationId, (tx) =>
        tx.customer.findMany({
          where: { organizationId },
          select: { id: true, name: true, email: true, phone: true, company: true, address: true },
        })
      )

      const duplicates: Record<
        number,
        { id: string; name: string; matchedOn: string; isExact: boolean }
      > = {}

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]
        for (const ex of existing) {
          // Match by email (non-empty)
          if (row.email && ex.email && row.email.toLowerCase() === ex.email.toLowerCase()) {
            const isExact =
              ex.name.toLowerCase() === row.name.toLowerCase() &&
              (ex.phone || '') === (row.phone || '')
            duplicates[i] = { id: ex.id, name: ex.name, matchedOn: 'email', isExact }
            break
          }
          // Match by phone (non-empty)
          if (
            row.phone &&
            ex.phone &&
            row.phone.replace(/\D/g, '') === ex.phone.replace(/\D/g, '')
          ) {
            const isExact =
              ex.name.toLowerCase() === row.name.toLowerCase() &&
              (ex.email || '').toLowerCase() === (row.email || '').toLowerCase()
            duplicates[i] = { id: ex.id, name: ex.name, matchedOn: 'phone', isExact }
            break
          }
          // Match by name (case-insensitive)
          if (ex.name.toLowerCase() === row.name.toLowerCase()) {
            const isExact =
              (ex.email || '').toLowerCase() === (row.email || '').toLowerCase() &&
              (ex.phone || '') === (row.phone || '')
            duplicates[i] = { id: ex.id, name: ex.name, matchedOn: 'name', isExact }
            break
          }
        }
      }

      return duplicates
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.CUSTOMERS },
      ],
    }
  )
}

export async function importCustomers(
  rows: { name: string; email?: string; phone?: string; company?: string; address?: string }[],
  mergeMap?: Record<number, string> // rowIndex → existing customer ID to update
) {
  return withAuth(
    async ({ userId, organizationId }) => {
      const features = await getFeatures(organizationId)
      const currentCount = await withTenant(organizationId, (tx) =>
        tx.customer.count({ where: { organizationId } })
      )

      type ValidRow = {
        name: string
        email: string | null
        phone: string | null
        company: string | null
        address: string | null
      }
      const toCreate: ValidRow[] = []
      const toMerge: { id: string; data: ValidRow }[] = []
      const errors: { row: number; error: string }[] = []
      let skipped = 0

      for (let i = 0; i < rows.length; i++) {
        const result = importCustomerRowSchema.safeParse(rows[i])
        if (!result.success) {
          errors.push({ row: i + 1, error: result.error.issues[0]?.message || 'Invalid data' })
          continue
        }

        const parsed: ValidRow = {
          name: result.data.name,
          email: result.data.email || null,
          phone: result.data.phone || null,
          company: result.data.company || null,
          address: result.data.address || null,
        }

        const mergeId = mergeMap?.[i]
        if (mergeId === '__skip__') {
          skipped++
        } else if (mergeId) {
          toMerge.push({ id: mergeId, data: parsed })
        } else {
          toCreate.push(parsed)
        }
      }

      const remaining = features.maxCustomers - currentCount
      if (toCreate.length > remaining) {
        throw new FeatureGatedError(
          'maxCustomers',
          `Customer limit reached. You can import ${remaining} more customer(s). Upgrade your plan for more.`
        )
      }

      // Inserts and merges together: a partial import that created half the
      // rows and then failed would leave the operator to work out which half.
      const merged = await withTenant(
        organizationId,
        async (tx) => {
          if (toCreate.length > 0) {
            await tx.customer.createMany({
              data: toCreate.map((c) => ({ ...c, userId, organizationId })),
            })
          }

          let count = 0
          for (const { id, data } of toMerge) {
            const res = await tx.customer.updateMany({
              where: { id, organizationId },
              data: {
                name: data.name,
                email: data.email,
                phone: data.phone,
                company: data.company,
                address: data.address,
              },
            })
            if (res.count > 0) count++
          }
          return count
        },
        // A spreadsheet import is one statement per merged row and a person
        // waiting on it.
        { timeout: 120_000 }
      )

      revalidatePath('/customers')
      return { imported: toCreate.length, merged, skipped, errors }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.CREATE, subject: PermissionSubject.CUSTOMERS },
      ],
    }
  )
}

export async function getCustomersList() {
  return withAuth(
    async ({ userId, organizationId }) => {
      return withTenant(organizationId, (tx) =>
        tx.customer.findMany({
          where: { organizationId },
          select: { id: true, name: true, company: true },
          orderBy: { name: 'asc' },
        })
      )
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.CUSTOMERS },
      ],
    }
  )
}

export async function searchCustomers(search?: string, limit = 20, offset = 0) {
  return withAuth(
    async ({ organizationId }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const where: any = { organizationId }
      if (search) {
        const words = search.trim().split(/\s+/).filter(Boolean)
        if (words.length > 1) {
          // Every word must match in at least one field
          where.AND = words.map((word) => ({
            OR: [
              { name: { contains: word, mode: 'insensitive' } },
              { email: { contains: word, mode: 'insensitive' } },
              { phone: { contains: word, mode: 'insensitive' } },
              { company: { contains: word, mode: 'insensitive' } },
              { customerNumber: { contains: word, mode: 'insensitive' } },
            ],
          }))
        } else {
          where.OR = [
            { name: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
            { phone: { contains: search, mode: 'insensitive' } },
            { company: { contains: search, mode: 'insensitive' } },
          ]
        }
      }
      return withTenant(organizationId, (tx) =>
        tx.customer.findMany({
          where,
          select: { id: true, name: true, company: true },
          orderBy: { name: 'asc' },
          skip: offset,
          take: limit,
        })
      )
    },
    {
      requiredPermissions: [
        { action: PermissionAction.READ, subject: PermissionSubject.CUSTOMERS },
      ],
    }
  )
}
