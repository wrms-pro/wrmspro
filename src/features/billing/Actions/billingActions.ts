'use server'

import { withTenant } from '@/lib/tenant-db'
import { withAuth } from '@/lib/with-auth'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { Prisma } from '@prisma/client'
import { effectiveDateSql } from '@/lib/date-sort'
import { NOT_VOIDED_SQL } from '@/features/invoices/Lib/invoiceStatus'

interface BillingSummary {
  totalRevenue: number
  totalPaid: number
  outstanding: number
  paidCount: number
  unpaidCount: number
  partialCount: number
}

async function getBillingSummary(organizationId: string): Promise<BillingSummary> {
  // Raw SQL is as unscoped as any other query: `service_records` and
  // `payments` both carry policies, and a statement issued outside a
  // transaction has no `app.current_organization` for them to compare
  // against. This summary would have read zero of everything, which the
  // page renders as a workshop that has never invoiced anyone.
  const rows = await withTenant(organizationId, async (tx) => {
    return tx.$queryRaw<
      {
        total_revenue: number
        total_paid: number
        outstanding: number
        paid_count: bigint
        unpaid_count: bigint
        partial_count: bigint
      }[]
    >(Prisma.sql`
      SELECT
        COALESCE(SUM(CASE WHEN sub.total > 0 THEN sub.total ELSE sub.cost END), 0) AS total_revenue,
        COALESCE(SUM(sub.paid), 0) AS total_paid,
        -- Per record and never negative: an overpayment on one invoice is that
        -- customer's credit, not a payment against another job. This used to
        -- be total_revenue - total_paid, which let overpayments cancel real
        -- debt and could go below zero.
        COALESCE(SUM(GREATEST((CASE WHEN sub.total > 0 THEN sub.total ELSE sub.cost END) - sub.paid, 0)), 0) AS outstanding,
        COUNT(*) FILTER (WHERE sub."manuallyPaid" = true OR (sub.paid >= (CASE WHEN sub.total > 0 THEN sub.total ELSE sub.cost END) AND (CASE WHEN sub.total > 0 THEN sub.total ELSE sub.cost END) > 0)) AS paid_count,
        COUNT(*) FILTER (WHERE sub."manuallyPaid" = false AND sub.paid > 0 AND sub.paid < (CASE WHEN sub.total > 0 THEN sub.total ELSE sub.cost END)) AS partial_count,
        -- A record with nothing to bill (no total, no cost) is not owed, so it
        -- is not "unpaid" either.
        COUNT(*) FILTER (WHERE sub."manuallyPaid" = false AND sub.paid = 0 AND (CASE WHEN sub.total > 0 THEN sub.total ELSE sub.cost END) > 0) AS unpaid_count
      FROM (
        SELECT
          sr."totalAmount" AS total,
          sr.cost,
          sr."manuallyPaid",
          CASE WHEN sr."manuallyPaid" = true
            THEN CASE WHEN sr."totalAmount" > 0 THEN sr."totalAmount" ELSE sr.cost END
            ELSE COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p."serviceRecordId" = sr.id), 0)
          END AS paid
        FROM service_records sr
        WHERE sr."organizationId" = ${organizationId}
          -- A withdrawn invoice is not revenue and is not owed. Without this
          -- these headline figures counted it twice over: once in total
          -- revenue, and again as one more unpaid invoice.
          AND ${Prisma.raw(NOT_VOIDED_SQL)}
      ) sub
    `)
  })

  const row = rows[0]
  const totalRevenue = Number(row?.total_revenue ?? 0)
  const totalPaid = Number(row?.total_paid ?? 0)

  return {
    totalRevenue,
    totalPaid,
    outstanding: Number(row?.outstanding ?? 0),
    paidCount: Number(row?.paid_count ?? 0),
    unpaidCount: Number(row?.unpaid_count ?? 0),
    partialCount: Number(row?.partial_count ?? 0),
  }
}

export async function getBillingHistory(params: {
  page?: number
  pageSize?: number
  search?: string
  status?: string
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}) {
  return withAuth(
    async ({ organizationId }) => {
      const page = params.page || 1
      const pageSize = params.pageSize || 20
      const skip = (page - 1) * pageSize

      const summary = await getBillingSummary(organizationId)

      // Raw SQL for every path: payment status and effective total are computed
      // values, and the displayed date is COALESCE(invoiceDate, startDateTime,
      // serviceDate) — only SQL can filter and sort by them exactly.
      {
        const searchCondition = params.search
          ? Prisma.sql`AND (
            sr.title ILIKE ${`%${params.search}%`}
            OR sr."invoiceNumber" ILIKE ${`%${params.search}%`}
            OR v.make ILIKE ${`%${params.search}%`}
            OR v.model ILIKE ${`%${params.search}%`}
          )`
          : Prisma.empty

        let statusCondition: Prisma.Sql
        // A voided invoice is neither paid, partly paid nor owed -- the summary
        // above already leaves it out, and the filters now agree with it, so
        // "Unpaid (5)" lists five rows rather than five plus the voided ones.
        if (params.status === 'paid') {
          statusCondition = Prisma.sql`AND voided_at IS NULL AND (manually_paid = true OR (paid_amount >= effective_total AND effective_total > 0))`
        } else if (params.status === 'partial') {
          statusCondition = Prisma.sql`AND voided_at IS NULL AND manually_paid = false AND paid_amount > 0 AND paid_amount < effective_total`
        } else if (params.status === 'unpaid') {
          statusCondition = Prisma.sql`AND voided_at IS NULL AND manually_paid = false AND paid_amount = 0 AND effective_total > 0`
        } else {
          statusCondition = Prisma.empty
        }

        // One transaction for both, and not only to declare the tenant: a
        // total taken a moment apart from the rows it counts can disagree
        // with them, which is how a paginator lands on an empty last page.
        const { total, rows } = await withTenant(organizationId, async (tx) => {
          const countRows = await tx.$queryRaw<{ cnt: bigint }[]>(Prisma.sql`
          SELECT COUNT(*) AS cnt FROM (
            SELECT
              sr.id,
              sr."manuallyPaid" AS manually_paid,
              CASE WHEN sr."totalAmount" > 0 THEN sr."totalAmount" ELSE sr.cost END AS effective_total,
              CASE WHEN sr."manuallyPaid" = true
                THEN CASE WHEN sr."totalAmount" > 0 THEN sr."totalAmount" ELSE sr.cost END
                ELSE COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p."serviceRecordId" = sr.id), 0)
              END AS paid_amount,
              (SELECT iv."voidedAt" FROM invoices iv WHERE iv."serviceRecordId" = sr.id LIMIT 1) AS voided_at
            FROM service_records sr
            LEFT JOIN vehicles v ON v.id = sr."vehicleId"
            WHERE sr."organizationId" = ${organizationId}
            ${searchCondition}
          ) sub
          WHERE 1=1 ${statusCondition}
        `)

          const total = Number(countRows[0]?.cnt ?? 0)

          const rows = await tx.$queryRaw<
            {
              id: string
              title: string | null
              invoiceNumber: string | null
              serviceDate: Date
              startDateTime: Date | null
              invoiceDate: Date | null
              effective_total: number
              paid_amount: number
              manually_paid: boolean
              vehicle_id: string | null
              vehicle_make: string | null
              vehicle_model: string | null
              vehicle_year: number | null
              vehicle_license_plate: string | null
              customer_id: string | null
              customer_name: string | null
              invoice_id: string | null
              voided_at: Date | null
            }[]
          >(Prisma.sql`
          SELECT
            sub.id,
            sub.title,
            sub."invoiceNumber",
            sub."serviceDate",
            sub."startDateTime",
            sub."invoiceDate",
            sub.effective_total,
            sub.paid_amount,
            sub.manually_paid,
            sub.vehicle_id,
            sub.vehicle_make,
            sub.vehicle_model,
            sub.vehicle_year,
            sub.vehicle_license_plate,
            sub.customer_id,
            sub.customer_name,
            sub.invoice_id,
            sub.voided_at
          FROM (
            SELECT
              sr.id,
              sr.title,
              sr."invoiceNumber",
              sr."serviceDate",
              sr."startDateTime",
              sr."invoiceDate",
              sr."manuallyPaid" AS manually_paid,
              CASE WHEN sr."totalAmount" > 0 THEN sr."totalAmount" ELSE sr.cost END AS effective_total,
              CASE WHEN sr."manuallyPaid" = true
                THEN CASE WHEN sr."totalAmount" > 0 THEN sr."totalAmount" ELSE sr.cost END
                ELSE COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p."serviceRecordId" = sr.id), 0)
              END AS paid_amount,
              v.id AS vehicle_id,
              v.make AS vehicle_make,
              v.model AS vehicle_model,
              v.year AS vehicle_year,
              v."licensePlate" AS vehicle_license_plate,
              c.id AS customer_id,
              c.name AS customer_name,
              -- The Invoice row, so the list can offer to void it. The join is
              -- LEFT and the id nullable on purpose: records raised before the
              -- Invoice split have no row yet, and those simply cannot be
              -- voided rather than showing a control that would fail.
              i.id AS invoice_id,
              i."voidedAt" AS voided_at
            FROM service_records sr
            LEFT JOIN vehicles v ON v.id = sr."vehicleId"
            LEFT JOIN customers c ON c.id = COALESCE(sr."customerId", v."customerId")
            LEFT JOIN invoices i ON i."serviceRecordId" = sr.id
            WHERE sr."organizationId" = ${organizationId}
            ${searchCondition}
          ) sub
          WHERE 1=1 ${statusCondition}
          ORDER BY ${(() => {
            const dir = params.sortOrder === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`
            switch (params.sortBy) {
              case 'invoiceNumber':
                return Prisma.sql`sub."invoiceNumber" ${dir} NULLS LAST`
              case 'title':
                return Prisma.sql`sub.title ${dir}`
              case 'vehicle':
                return Prisma.sql`sub.vehicle_make ${dir}, sub.vehicle_model ${dir}, sub.vehicle_year ${dir}`
              case 'customer':
                return Prisma.sql`sub.customer_name ${dir} NULLS LAST`
              case 'total':
                return Prisma.sql`sub.effective_total ${dir}`
              case 'date':
                return Prisma.sql`${effectiveDateSql('sub')} ${dir}`
              default:
                return Prisma.sql`${effectiveDateSql('sub')} DESC`
            }
          })()}
          LIMIT ${pageSize} OFFSET ${skip}
        `)

          return { total, rows }
        })

        return {
          records: rows.map((r) => {
            const effectiveTotal = Number(r.effective_total)
            const paidAmount = Number(r.paid_amount)
            const manuallyPaid = r.manually_paid
            const paymentStatus =
              manuallyPaid || (paidAmount >= effectiveTotal && effectiveTotal > 0)
                ? 'paid'
                : paidAmount > 0
                  ? 'partial'
                  : 'unpaid'
            return {
              id: r.id,
              title: r.title || '',
              invoiceNumber: r.invoiceNumber,
              startDateTime: r.startDateTime,
              serviceDate: r.invoiceDate ?? r.startDateTime ?? r.serviceDate,
              totalAmount: effectiveTotal,
              totalPaid: paidAmount,
              status: paymentStatus,
              vehicle: r.vehicle_id
                ? {
                    id: r.vehicle_id,
                    make: r.vehicle_make || '',
                    model: r.vehicle_model || '',
                    year: r.vehicle_year || 0,
                    licensePlate: r.vehicle_license_plate,
                  }
                : null,
              customer: r.customer_id ? { id: r.customer_id, name: r.customer_name || '' } : null,
              invoiceId: r.invoice_id,
              voidedAt: r.voided_at,
            }
          }),
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
          summary,
        }
      }
    },
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.BILLING }],
      skipSubscriptionCheck: true,
    }
  )
}
