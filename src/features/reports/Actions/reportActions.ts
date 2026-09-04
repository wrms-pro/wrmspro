'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { netLineTotal } from '@/lib/tax'
import { Money } from '@/lib/money'
import { factorFromColumn, moneyFromColumn } from '@/lib/money-prisma'
import { effectiveTotal } from '@/features/invoices/Lib/invoiceAmounts'
import {
  queryCustomerReport,
  queryCustomerRetentionReport,
  queryInventoryReport,
  queryJobAnalyticsReport,
  queryPartsUsageReport,
  queryPastDueInvoicesReport,
  queryRevenueReport,
  queryServiceReport,
  queryTaxReport,
  queryTechnicianReport,
} from '@/features/reports/Lib/reportQueries'
import { lineTotal } from '@/features/inventory/Lib/partPricing'

/**
 * Sum monetary amounts exactly.
 *
 * Reports are read-only, but two of these sums drive decisions rather than
 * decoration: an outstanding balance decides whether an invoice is chased,
 * and the taxable base is remitted. Float summation leaves a fully-settled
 * invoice at ~1e-13 instead of 0.
 *
 * Quantities and labour hours are deliberately left as plain numbers -- they
 * are not money, and Money is the wrong type for them.
 */
export async function getRevenueReport(params: { startDate?: string; endDate?: string }) {
  return withAuth(
    async ({ organizationId }) => {
      const start = params.startDate
        ? new Date(params.startDate)
        : new Date(new Date().getFullYear(), 0, 1)
      const end = params.endDate ? new Date(params.endDate) : new Date()
      end.setHours(23, 59, 59, 999)

      return queryRevenueReport(organizationId, start, end)
    },
    { requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.REPORTS }] }
  )
}

export async function getServiceReport(params: { startDate?: string; endDate?: string }) {
  return withAuth(
    async ({ organizationId }) => {
      const start = params.startDate
        ? new Date(params.startDate)
        : new Date(new Date().getFullYear(), 0, 1)
      const end = params.endDate ? new Date(params.endDate) : new Date()
      end.setHours(23, 59, 59, 999)

      return queryServiceReport(organizationId, start, end)
    },
    { requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.REPORTS }] }
  )
}

export async function getCustomerReport(params: { startDate?: string; endDate?: string }) {
  return withAuth(
    async ({ organizationId }) => {
      const start = params.startDate
        ? new Date(params.startDate)
        : new Date(new Date().getFullYear(), 0, 1)
      const end = params.endDate ? new Date(params.endDate) : new Date()
      end.setHours(23, 59, 59, 999)

      return queryCustomerReport(organizationId, start, end)
    },
    { requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.REPORTS }] }
  )
}

export async function getTechnicianReport(params: { startDate?: string; endDate?: string }) {
  return withAuth(
    async ({ organizationId }) => {
      const start = params.startDate
        ? new Date(params.startDate)
        : new Date(new Date().getFullYear(), 0, 1)
      const end = params.endDate ? new Date(params.endDate) : new Date()
      end.setHours(23, 59, 59, 999)

      return queryTechnicianReport(organizationId, start, end)
    },
    { requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.REPORTS }] }
  )
}

export async function getPartsUsageReport(params: { startDate?: string; endDate?: string }) {
  return withAuth(
    async ({ organizationId }) => {
      const start = params.startDate
        ? new Date(params.startDate)
        : new Date(new Date().getFullYear(), 0, 1)
      const end = params.endDate ? new Date(params.endDate) : new Date()
      end.setHours(23, 59, 59, 999)

      return queryPartsUsageReport(organizationId, start, end)
    },
    { requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.REPORTS }] }
  )
}

export async function getJobAnalyticsReport(params: { startDate?: string; endDate?: string }) {
  return withAuth(
    async ({ organizationId }) => {
      const start = params.startDate
        ? new Date(params.startDate)
        : new Date(new Date().getFullYear(), 0, 1)
      const end = params.endDate ? new Date(params.endDate) : new Date()
      end.setHours(23, 59, 59, 999)

      return queryJobAnalyticsReport(organizationId, start, end)
    },
    { requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.REPORTS }] }
  )
}

export async function getCustomerRetentionReport(params: { startDate?: string; endDate?: string }) {
  return withAuth(
    async ({ organizationId }) => {
      const start = params.startDate
        ? new Date(params.startDate)
        : new Date(new Date().getFullYear(), 0, 1)
      const end = params.endDate ? new Date(params.endDate) : new Date()
      end.setHours(23, 59, 59, 999)

      return queryCustomerRetentionReport(organizationId, start, end)
    },
    { requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.REPORTS }] }
  )
}

export async function getInventoryReport() {
  return withAuth(async ({ organizationId }) => queryInventoryReport(organizationId), {
    requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.REPORTS }],
  })
}

export async function getPastDueInvoicesReport() {
  return withAuth(async ({ organizationId }) => queryPastDueInvoicesReport(organizationId), {
    requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.REPORTS }],
  })
}

export async function getVehicleReport(params: {
  vehicleId: string
  startDate?: string
  endDate?: string
}) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const start = params.startDate
          ? new Date(params.startDate)
          : new Date(new Date().getFullYear(), 0, 1)
        const end = params.endDate ? new Date(params.endDate) : new Date()
        end.setHours(23, 59, 59, 999)

        const vehicle = await tx.vehicle.findFirst({
          where: { id: params.vehicleId, organizationId },
          select: {
            id: true,
            year: true,
            make: true,
            model: true,
            vin: true,
            licensePlate: true,
            mileage: true,
            customer: { select: { name: true } },
          },
        })
        if (!vehicle) throw new Error('Vehicle not found')

        const records = await tx.serviceRecord.findMany({
          where: {
            vehicleId: params.vehicleId,
            organizationId,
            startDateTime: { gte: start, lte: end },
          },
          select: {
            id: true,
            title: true,
            type: true,
            status: true,
            serviceDate: true,
            startDateTime: true,
            totalAmount: true,
            cost: true,
            taxRate: true,
            taxInclusive: true,
            techName: true,
            technician: { select: { name: true } },
            partItems: {
              select: {
                name: true,
                partNumber: true,
                quantity: true,
                unit: true,
                unitCost: true,
                total: true,
              },
            },
            laborItems: { select: { hours: true, total: true } },
          },
          orderBy: [{ startDateTime: { sort: 'desc', nulls: 'last' } }, { serviceDate: 'desc' }],
        })

        let totalCost = 0
        let totalPartsUsed = 0
        let totalLaborHours = 0
        const typeCounts: Record<string, { count: number; totalCost: number }> = {}
        const monthly: Record<
          string,
          { partsCost: number; laborCost: number; totalCost: number; count: number }
        > = {}
        const partUsage: Record<
          string,
          { partNumber: string | null; quantity: number; unit: string | null; totalCost: number }
        > = {}
        const partNames: Record<string, string> = {}

        for (const r of records) {
          const total = effectiveTotal(r)
          totalCost = moneyFromColumn(totalCost).add(total).toNumber()

          const partsCost = Money.sum(
            r.partItems.map((p) =>
              moneyFromColumn(p.unitCost).multiply(factorFromColumn(p.quantity))
            )
          )
            .round(2)
            .toNumber()
          // Labor "cost" here is what was charged to the customer for labor.
          // Net (pre-tax) so monthly breakdowns are consistent across modes.
          const laborCost = Money.sum(
            r.laborItems.map((l) =>
              moneyFromColumn(netLineTotal(l.total, r.taxRate, r.taxInclusive))
            )
          )
            .round(2)
            .toNumber()
          const laborHrs = r.laborItems.reduce((s, l) => s + Number(l.hours), 0)
          totalPartsUsed += r.partItems.reduce((s, p) => s + Number(p.quantity), 0)
          totalLaborHours += laborHrs

          if (!typeCounts[r.type]) typeCounts[r.type] = { count: 0, totalCost: 0 }
          typeCounts[r.type].count += 1
          typeCounts[r.type].totalCost = moneyFromColumn(typeCounts[r.type].totalCost)
            .add(total)
            .toNumber()

          const _d = r.startDateTime ?? r.serviceDate
          const month = `${_d.getFullYear()}-${String(_d.getMonth() + 1).padStart(2, '0')}`
          if (!monthly[month])
            monthly[month] = { partsCost: 0, laborCost: 0, totalCost: 0, count: 0 }
          // Exact, like the totalCost beside them. A vehicle's cost history sums
          // every job it has ever had.
          monthly[month].partsCost = moneyFromColumn(monthly[month].partsCost)
            .add(moneyFromColumn(partsCost))
            .toNumber()
          monthly[month].laborCost = moneyFromColumn(monthly[month].laborCost)
            .add(moneyFromColumn(laborCost))
            .toNumber()
          monthly[month].totalCost = moneyFromColumn(monthly[month].totalCost).add(total).toNumber()
          monthly[month].count += 1

          for (const p of r.partItems) {
            const key = p.name.toLowerCase()
            if (!partUsage[key])
              partUsage[key] = {
                partNumber: p.partNumber,
                quantity: 0,
                unit: p.unit ?? null,
                totalCost: 0,
              }
            partUsage[key].quantity += Number(p.quantity)
            partUsage[key].totalCost = moneyFromColumn(partUsage[key].totalCost)
              .add(moneyFromColumn(lineTotal(p.quantity, p.unitCost)))
              .round(2)
              .toNumber()
            if (p.partNumber && !partUsage[key].partNumber) partUsage[key].partNumber = p.partNumber
            if (p.unit && !partUsage[key].unit) partUsage[key].unit = p.unit
            if (!partNames[key]) partNames[key] = p.name
          }
        }

        return {
          vehicleInfo: {
            id: vehicle.id,
            year: vehicle.year,
            make: vehicle.make,
            model: vehicle.model,
            vin: vehicle.vin,
            licensePlate: vehicle.licensePlate,
            mileage: vehicle.mileage,
            customerName: vehicle.customer?.name ?? null,
          },
          summary: {
            totalServices: records.length,
            totalCost,
            totalPartsUsed,
            totalLaborHours,
            repairCount: typeCounts['repair']?.count ?? 0,
            maintenanceCount: typeCounts['maintenance']?.count ?? 0,
            upgradeCount: typeCounts['upgrade']?.count ?? 0,
            inspectionCount: typeCounts['inspection']?.count ?? 0,
          },
          monthlyCosts: Object.entries(monthly)
            .map(([month, data]) => ({ month, ...data }))
            .sort((a, b) => a.month.localeCompare(b.month)),
          serviceTypeBreakdown: Object.entries(typeCounts)
            .map(([type, data]) => ({ type, ...data }))
            .sort((a, b) => b.count - a.count),
          topParts: Object.entries(partUsage)
            .map(([key, data]) => ({ name: partNames[key] || key, ...data }))
            .sort((a, b) => b.quantity - a.quantity)
            .slice(0, 20),
          serviceHistory: records.map((r) => ({
            id: r.id,
            title: r.title,
            type: r.type,
            status: r.status,
            date: (r.startDateTime ?? r.serviceDate).toISOString().split('T')[0],
            totalAmount: effectiveTotal(r).toNumber(),
            partsCount: r.partItems.reduce((s, p) => s + Number(p.quantity), 0),
            laborHours: r.laborItems.reduce((s, l) => s + Number(l.hours), 0),
            techName: r.technician?.name ?? r.techName ?? null,
          })),
        }
      }),
    { requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.REPORTS }] }
  )
}

export async function getTaxReport(params: { startDate?: string; endDate?: string }) {
  return withAuth(
    async ({ organizationId }) => {
      const start = params.startDate
        ? new Date(params.startDate)
        : new Date(new Date().getFullYear(), 0, 1)
      const end = params.endDate ? new Date(params.endDate) : new Date()
      end.setHours(23, 59, 59, 999)

      return queryTaxReport(organizationId, start, end)
    },
    { requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.REPORTS }] }
  )
}
