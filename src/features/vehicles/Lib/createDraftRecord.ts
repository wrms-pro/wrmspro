import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import type { Prisma } from '@prisma/client'
import { highestInvoiceNumber, nextNumberAfter } from '@/lib/document-numbers'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import {
  resolveWorkOrderTitle,
  workOrderTitleTemplateFrom,
  workOrderTitleValues,
} from './workOrderTitle'

/** Enough retries to step past a burst of concurrent drafts, not a spin. */
const MAX_NUMBER_ATTEMPTS = 5

/**
 * Shared draft-record creation for both work orders (with a vehicle) and
 * counter sales (no vehicle, direct customer link). Resolves invoice number,
 * default technician, tax settings and schedule times identically.
 */
export async function createDraftRecord(
  { organizationId, userId }: { organizationId: string; userId: string },
  opts: {
    vehicleId: string | null
    customerId: string | null
    customerExempt: boolean
    title?: string
    startDateTime?: Date
    endDateTime?: Date
    technicianId?: string
    /** Bay the job was booked into, when it was created from the work board. */
    workBayId?: string
  }
) {
  // Read once, outside the transaction: the invoice prefix below and the
  // schedule defaults further down must agree on what today is.
  const now = new Date()

  // One transaction for the preparation. The creation below cannot join it:
  // its retry catches a duplicate invoice number, and a unique violation
  // aborts the transaction it happened in, so every attempt after the first
  // would run on a connection Postgres has already refused.
  const {
    settingsMap,
    shopName,
    techName,
    resolvedTechId,
    prefix,
    nextNum,
    vehicleInfo,
    customerName,
  } = await withTenant(organizationId, async (tx) => {
    const [settings, org, currentUser, vehicleRow, customerRow] = await Promise.all([
      tx.appSetting.findMany({
        where: {
          organizationId,
          key: {
            in: [
              'workshop.invoicePrefix',
              'workshop.invoiceStartNumber',
              'workshop.defaultTechnician',
              'workshop.defaultTechnicianId',
              'workshop.defaultTaxRate',
              'workshop.taxEnabled',
              'workshop.taxInclusive',
              'workboard.workDayStart',
              SETTING_KEYS.WORK_ORDER_TITLE_TEMPLATE,
            ],
          },
        },
      }),
      db.organization.findUnique({
        where: { id: organizationId },
        select: { name: true },
      }),
      db.user.findUnique({
        where: { id: userId },
        select: { name: true },
      }),
      opts.vehicleId
        ? tx.vehicle.findFirst({
            where: { id: opts.vehicleId, organizationId },
            select: {
              licensePlate: true,
              make: true,
              model: true,
              year: true,
              vin: true,
              customer: { select: { name: true } },
            },
          })
        : Promise.resolve(null),
      !opts.vehicleId && opts.customerId
        ? tx.customer.findFirst({
            where: { id: opts.customerId, organizationId },
            select: { name: true },
          })
        : Promise.resolve(null),
    ])
    const settingsMap: Record<string, string> = {}
    for (const s of settings) settingsMap[s.key] = s.value

    const shopName = org?.name || undefined
    let techName = currentUser?.name || undefined

    // Resolve technician: explicit param > default setting by ID > legacy default by name
    let resolvedTechId = opts.technicianId
    if (!resolvedTechId) {
      const defaultId = settingsMap['workshop.defaultTechnicianId']
      if (defaultId) {
        const defaultTech = await tx.technician.findFirst({
          where: { id: defaultId, organizationId, isActive: true },
          select: { id: true, name: true },
        })
        if (defaultTech) {
          resolvedTechId = defaultTech.id
          techName = defaultTech.name
        }
      }
      // Legacy fallback: look up by name
      if (!resolvedTechId && settingsMap['workshop.defaultTechnician']) {
        const defaultTech = await tx.technician.findFirst({
          where: {
            organizationId,
            name: settingsMap['workshop.defaultTechnician'],
            isActive: true,
          },
          select: { id: true, name: true },
        })
        if (defaultTech) {
          resolvedTechId = defaultTech.id
          techName = defaultTech.name
        }
      }
    }

    // If a technician is resolved (explicit or default), use their name
    if (resolvedTechId) {
      const tech = await tx.technician.findFirst({
        where: { id: resolvedTechId, organizationId },
        select: { name: true },
      })
      if (tech) techName = tech.name
    }

    const rawPrefix = settingsMap['workshop.invoicePrefix'] ?? '{year}-'
    const prefix = rawPrefix
      .replace('{year}', now.getFullYear().toString())
      .replace('{month}', String(now.getMonth() + 1).padStart(2, '0'))

    const startNumber = parseInt(settingsMap['workshop.invoiceStartNumber'] || '0', 10)
    const highest = await highestInvoiceNumber(organizationId, tx)
    const nextNum = nextNumberAfter(highest, startNumber)

    if (startNumber && nextNum === startNumber) {
      await tx.appSetting.updateMany({
        where: { organizationId, key: 'workshop.invoiceStartNumber' },
        data: { value: '' },
      })
    }

    return {
      settingsMap,
      shopName,
      techName,
      resolvedTechId,
      prefix,
      nextNum,
      vehicleInfo: vehicleRow,
      customerName: vehicleRow?.customer?.name ?? customerRow?.name ?? null,
    }
  })

  // Apply default tax rate from settings (if tax is enabled).
  // Tax-exempt customers always get a 0% rate regardless of org default.
  const taxEnabled = settingsMap['workshop.taxEnabled'] !== 'false'
  const defaultTaxRate =
    taxEnabled && !opts.customerExempt ? Number(settingsMap['workshop.defaultTaxRate']) || 0 : 0
  const taxInclusive = settingsMap['workshop.taxInclusive'] === 'true'

  // Default to today's date at work day start time (from settings, fallback 07:00)
  let defaultStart: Date
  if (!opts.startDateTime) {
    const workDayStart = settingsMap['workboard.workDayStart'] || '07:00'
    const [h, m] = workDayStart.split(':').map(Number)
    defaultStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0, 0)
  } else {
    defaultStart = opts.startDateTime
  }
  // serviceDate should be date-only (start of day)
  const serviceDate = new Date(
    defaultStart.getFullYear(),
    defaultStart.getMonth(),
    defaultStart.getDate()
  )

  const dateStr = `${serviceDate.getFullYear()}-${String(serviceDate.getMonth() + 1).padStart(2, '0')}-${String(serviceDate.getDate()).padStart(2, '0')}`
  const titleTemplate = workOrderTitleTemplateFrom(
    settingsMap,
    SETTING_KEYS.WORK_ORDER_TITLE_TEMPLATE
  )

  // Two drafts started at the same moment read the same maximum and would be
  // issued the same number. Once the unique index in
  // prisma/manual/invoice-number-unique.sql is applied, the loser gets P2002
  // here and takes the next number instead of failing at the user; until then
  // the retry never fires and nothing stops the duplicate.
  for (let attempt = 0; ; attempt++) {
    try {
      // A fresh transaction per attempt, for the reason above.
      return await withTenant(organizationId, (tx) =>
        createWithNumber(tx, `${prefix}${nextNum + attempt}`)
      )
    } catch (err: unknown) {
      const conflict = err && typeof err === 'object' && (err as { code?: string }).code === 'P2002'
      if (!conflict || attempt >= MAX_NUMBER_ATTEMPTS) throw err
    }
  }

  function createWithNumber(tx: Prisma.TransactionClient, invoiceNumber: string) {
    const resolvedTitle =
      opts.title ??
      resolveWorkOrderTitle(
        titleTemplate,
        workOrderTitleValues({
          orderNumber: invoiceNumber,
          vehicle: vehicleInfo,
          customerName,
          technicianName: techName,
          date: dateStr,
        })
      )
    return tx.serviceRecord.create({
      data: {
        organizationId,
        title: resolvedTitle,
        type: 'maintenance',
        status: 'pending',
        vehicleId: opts.vehicleId,
        customerId: opts.customerId,
        shopName,
        techName,
        technicianId: resolvedTechId || undefined,
        workBayId: opts.workBayId || undefined,
        invoiceNumber,
        taxRate: defaultTaxRate,
        taxInclusive,
        serviceDate,
        invoiceDate: serviceDate,
        startDateTime: defaultStart,
        endDateTime: opts.endDateTime ?? new Date(defaultStart.getTime() + 3600000),
      },
    })
  }
}
