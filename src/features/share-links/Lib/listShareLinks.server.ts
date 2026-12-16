/* Ported & adapted for WRMS Pro from TorqVoice (Elastic License 2.0) */
import 'server-only'

import { shareExpiry } from '@/lib/share-expiry'
import {
  INVOICE_PAYMENT_COLUMNS,
  loadShareExpiryContext,
  SHARE_FACT_COLUMNS,
  shareFacts,
} from '@/lib/share-link.server'
import { withTenant } from '@/lib/tenant-db'
import {
  type ShareLinkPage,
  type ShareLinkRow,
  type ShareLinkRowKind,
  type ShareLinkStatusFilter,
  shareLinkKey,
} from '../Schema/shareLinkSchema'
import { toExpiryView } from './shareLinkDocument.server'

export type { ShareLinkPage, ShareLinkRow, ShareLinkRowKind, ShareLinkStatusFilter }
export { shareLinkKey }

export interface ShareLinkFilters {
  status: ShareLinkStatusFilter
  kind: ShareLinkRowKind | 'all'
  search: string
}

export interface ShareLinkQuery extends ShareLinkFilters {
  page: number
  pageSize: number
}

const VEHICLE = {
  select: {
    make: true,
    model: true,
    year: true,
    licensePlate: true,
    customer: { select: { name: true } },
  },
} as const

type VehicleRow = {
  make: string | null
  model: string | null
  year: number | null
  licensePlate: string | null
  customer: { name: string } | null
} | null

function vehicleLabel(v: Omit<NonNullable<VehicleRow>, 'customer'> | null): string {
  if (!v) return ''
  const name = [v.year, v.make, v.model].filter(Boolean).join(' ')
  return [name, v.licensePlate].filter(Boolean).join(' · ')
}

const MAX_COLLECT_PER_KIND = 500

async function collectShareLinks(organizationId: string): Promise<ShareLinkRow[]> {
  const context = await loadShareExpiryContext(organizationId)
  const now = new Date()
  const shared = { organizationId, publicToken: { not: null } }

  const [invoices, quotes, inspections, reports] = await withTenant(organizationId, async (tx) => {
    const invoices = await tx.serviceRecord.findMany({
      where: {
        organizationId,
        OR: [{ publicToken: { not: null } }, { invoice: { publicToken: { not: null } } }],
      },
      orderBy: { createdAt: 'desc' },
      take: MAX_COLLECT_PER_KIND,
      select: {
        id: true,
        publicToken: true,
        invoice: { select: { publicToken: true } },
        title: true,
        invoiceNumber: true,
        vehicleId: true,
        viewCount: true,
        customer: { select: { name: true } },
        vehicle: VEHICLE,
        ...SHARE_FACT_COLUMNS,
        ...INVOICE_PAYMENT_COLUMNS,
      },
    })
    const quotes = await tx.quote.findMany({
      where: shared,
      orderBy: { createdAt: 'desc' },
      take: MAX_COLLECT_PER_KIND,
      select: {
        id: true,
        publicToken: true,
        title: true,
        quoteNumber: true,
        viewCount: true,
        customer: { select: { name: true } },
        vehicle: VEHICLE,
        ...SHARE_FACT_COLUMNS,
      },
    })
    const inspections = await tx.inspection.findMany({
      where: shared,
      orderBy: { createdAt: 'desc' },
      take: MAX_COLLECT_PER_KIND,
      select: {
        id: true,
        publicToken: true,
        template: { select: { name: true } },
        vehicle: VEHICLE,
        ...SHARE_FACT_COLUMNS,
      },
    })
    const reports = await tx.statusReport.findMany({
      where: { organizationId, status: { not: 'draft' } },
      orderBy: { createdAt: 'desc' },
      take: MAX_COLLECT_PER_KIND,
      select: {
        id: true,
        publicToken: true,
        title: true,
        sentAt: true,
        createdAt: true,
        expiresAt: true,
        serviceRecord: { select: { id: true, title: true, vehicleId: true, vehicle: VEHICLE } },
      },
    })
    return [invoices, quotes, inspections, reports] as const
  })

  const rows: ShareLinkRow[] = []

  for (const r of invoices) {
    rows.push({
      kind: 'invoice',
      id: r.id,
      token: r.invoice?.publicToken ?? r.publicToken ?? '',
      label: r.invoiceNumber || r.title,
      detail: vehicleLabel(r.vehicle),
      customer: r.customer?.name ?? r.vehicle?.customer?.name ?? '',
      href: r.vehicleId ? `/vehicles/${r.vehicleId}/service/${r.id}` : `/sales/${r.id}`,
      sharedAt: r.sharedAt?.toISOString() ?? null,
      viewCount: r.viewCount,
      expiry: toExpiryView(
        shareExpiry(shareFacts(r, r), context.rules.invoice, context.timeZone),
        context.rules.invoice,
        context.timeZone,
        now
      ),
    })
  }

  for (const r of quotes) {
    rows.push({
      kind: 'quote',
      id: r.id,
      token: r.publicToken ?? '',
      label: r.quoteNumber || r.title,
      detail: vehicleLabel(r.vehicle),
      customer: r.customer?.name ?? r.vehicle?.customer?.name ?? '',
      href: `/quotes/${r.id}`,
      sharedAt: r.sharedAt?.toISOString() ?? null,
      viewCount: r.viewCount,
      expiry: toExpiryView(
        shareExpiry(shareFacts(r), context.rules.quote, context.timeZone),
        context.rules.quote,
        context.timeZone,
        now
      ),
    })
  }

  for (const r of inspections) {
    rows.push({
      kind: 'inspection',
      id: r.id,
      token: r.publicToken ?? '',
      label: r.template.name,
      detail: vehicleLabel(r.vehicle),
      customer: r.vehicle?.customer?.name ?? '',
      href: `/inspections/${r.id}`,
      sharedAt: r.sharedAt?.toISOString() ?? null,
      viewCount: null,
      expiry: toExpiryView(
        shareExpiry(shareFacts(r), context.rules.inspection, context.timeZone),
        context.rules.inspection,
        context.timeZone,
        now
      ),
    })
  }

  for (const r of reports) {
    const job = r.serviceRecord
    const vehicle = job?.vehicle ?? null
    rows.push({
      kind: 'statusReport',
      id: r.id,
      token: r.publicToken,
      label: r.title || job?.title || '',
      detail: vehicleLabel(vehicle),
      customer: vehicle?.customer?.name ?? '',
      href: job
        ? job.vehicleId
          ? `/vehicles/${job.vehicleId}/service/${job.id}`
          : `/sales/${job.id}`
        : '/',
      sharedAt: (r.sentAt ?? r.createdAt).toISOString(),
      viewCount: null,
      expiry: toExpiryView(
        r.expiresAt
          ? { kind: 'date', at: r.expiresAt, source: 'document' }
          : { kind: 'never', source: 'document' },
        { mode: 'never', days: 0 },
        context.timeZone,
        now
      ),
    })
  }

  return rows
}

function compareShareLinks(
  a: { sharedAt: string | null; key: string },
  b: { sharedAt: string | null; key: string }
) {
  if (a.sharedAt !== b.sharedAt) {
    if (a.sharedAt === null) return 1
    if (b.sharedAt === null) return -1
    return a.sharedAt < b.sharedAt ? 1 : -1
  }
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0
}

export function filterShareLinks(rows: ShareLinkRow[], query: ShareLinkFilters) {
  const needle = query.search.trim().toLowerCase()
  return rows
    .filter((r) => query.kind === 'all' || r.kind === query.kind)
    .filter((r) =>
      query.status === 'all'
        ? true
        : query.status === 'expired'
          ? r.expiry.expired
          : !r.expiry.expired
    )
    .filter(
      (r) =>
        !needle || [r.label, r.detail, r.customer].some((s) => s.toLowerCase().includes(needle))
    )
    .sort((a, b) =>
      compareShareLinks(
        { sharedAt: a.sharedAt, key: shareLinkKey(a) },
        { sharedAt: b.sharedAt, key: shareLinkKey(b) }
      )
    )
}

export async function listShareLinks(
  organizationId: string,
  query: ShareLinkQuery
): Promise<ShareLinkPage> {
  const rows = await collectShareLinks(organizationId)
  const counts = {
    active: rows.filter((r) => !r.expiry.expired).length,
    expired: rows.filter((r) => r.expiry.expired).length,
  }
  const filtered = filterShareLinks(rows, query)
  const pageSize = Math.min(Math.max(query.pageSize, 1), 100)
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const page = Math.min(Math.max(query.page, 1), totalPages)
  return {
    organizationId,
    rows: filtered.slice((page - 1) * pageSize, page * pageSize),
    total: filtered.length,
    page,
    pageSize,
    totalPages,
    counts,
  }
}
