/* Ported & adapted for WRMS Pro from TorqVoice (Elastic License 2.0) */
import 'server-only'

import { cache } from 'react'
import { getCustomerSession } from '@/lib/customer-session'
import type { DecimalLike } from '@/lib/money-prisma'
import { resolvePortalOrg } from '@/lib/portal-slug'
import {
  ALL_SHARE_EXPIRY_SETTING_KEYS,
  invoicePayment,
  isShareExpired,
  readShareExpiryRules,
  type ShareExpiry,
  type ShareExpiryRules,
  shareExpiry,
  type ShareKind,
  type ShareLinkFacts,
} from '@/lib/share-expiry'
import { withTenant } from '@/lib/tenant-db'
import { resolveWorkshopTimeZone } from '@/lib/timezone'

const TIMEZONE_KEYS = ['workshop.timezone', 'workshop.timezoneDetected']

export interface ShareExpiryContext {
  rules: ShareExpiryRules
  timeZone: string
}

export async function loadShareExpiryContext(organizationId: string): Promise<ShareExpiryContext> {
  const rows = await withTenant(organizationId, (tx) =>
    tx.appSetting.findMany({
      where: { organizationId, key: { in: [...ALL_SHARE_EXPIRY_SETTING_KEYS, ...TIMEZONE_KEYS] } },
      select: { key: true, value: true },
    })
  )
  const map: Record<string, string> = {}
  for (const row of rows) map[row.key] = row.value
  return {
    rules: readShareExpiryRules(map),
    timeZone: resolveWorkshopTimeZone(map['workshop.timezone'], map['workshop.timezoneDetected']),
  }
}

export const SHARE_FACT_COLUMNS = {
  sharedAt: true,
  shareRenewedAt: true,
  shareExpiresAt: true,
  shareNeverExpires: true,
} as const

export const INVOICE_PAYMENT_COLUMNS = {
  totalAmount: true,
  manuallyPaid: true,
  manuallyPaidAt: true,
  payments: { select: { amount: true, date: true } },
} as const

type FactRow = {
  sharedAt: Date | null
  shareRenewedAt: Date | null
  shareExpiresAt: Date | null
  shareNeverExpires: boolean
}

type InvoicePaymentRow = {
  totalAmount: DecimalLike | number | string
  manuallyPaid: boolean
  manuallyPaidAt: Date | null
  payments: { amount: DecimalLike | number | string; date: Date }[]
}

export function shareFacts(row: FactRow, invoice?: InvoicePaymentRow): ShareLinkFacts {
  return {
    sharedAt: row.sharedAt,
    renewedAt: row.shareRenewedAt,
    expiresAt: row.shareExpiresAt,
    neverExpires: row.shareNeverExpires,
    payment: invoice ? invoicePayment(invoice) : undefined,
  }
}

export interface SharedDocument {
  id: string
  organizationId: string
  expiry: ShareExpiry
  open: boolean
}

interface Found {
  id: string
  organizationId: string
  customerIds: (string | null | undefined)[]
  facts: () => ShareLinkFacts
}

async function findByToken(
  kind: ShareKind,
  token: string,
  organizationId?: string
): Promise<Found | null> {
  if (!organizationId) return null

  return withTenant(organizationId, async (tx) => {
    if (kind === 'invoice') {
      const row = await tx.serviceRecord.findFirst({
        where: {
          organizationId,
          OR: [{ publicToken: token }, { invoice: { publicToken: token } }],
        },
        select: {
          id: true,
          organizationId: true,
          customerId: true,
          vehicle: { select: { customerId: true } },
          ...SHARE_FACT_COLUMNS,
          ...INVOICE_PAYMENT_COLUMNS,
        },
      })
      if (!row?.organizationId) return null
      return {
        id: row.id,
        organizationId: row.organizationId,
        customerIds: [row.customerId, row.vehicle?.customerId],
        facts: () => shareFacts(row, row),
      }
    }

    if (kind === 'quote') {
      const row = await tx.quote.findFirst({
        where: { organizationId, publicToken: token },
        select: {
          id: true,
          organizationId: true,
          customerId: true,
          ...SHARE_FACT_COLUMNS,
        },
      })
      if (!row?.organizationId) return null
      return {
        id: row.id,
        organizationId: row.organizationId,
        customerIds: [row.customerId],
        facts: () => shareFacts(row),
      }
    }

    const row = await tx.inspection.findFirst({
      where: { organizationId, publicToken: token },
      select: {
        id: true,
        organizationId: true,
        vehicle: { select: { customerId: true } },
        ...SHARE_FACT_COLUMNS,
      },
    })
    if (!row?.organizationId) return null
    return {
      id: row.id,
      organizationId: row.organizationId,
      customerIds: [row.vehicle?.customerId],
      facts: () => shareFacts(row),
    }
  })
}

async function isPortalOwner(found: Found): Promise<boolean> {
  try {
    const session = await getCustomerSession()
    if (!session || session.organizationId !== found.organizationId) return false
    return found.customerIds.some((id) => id === session.customerId)
  } catch {
    return false
  }
}

export async function findSharedDocument(
  kind: ShareKind,
  token: string,
  organizationId: string
): Promise<SharedDocument | null> {
  if (!token || !organizationId) return null
  const found = await findByToken(kind, token, organizationId)
  if (!found || found.organizationId !== organizationId) return null

  const context = await loadShareExpiryContext(found.organizationId)
  const expiry = shareExpiry(found.facts(), context.rules[kind], context.timeZone)
  const expired = isShareExpired(expiry)
  const open = !expired || (await isPortalOwner(found))
  return { id: found.id, organizationId: found.organizationId, expiry, open }
}

export type ShareLinkLookup<T> =
  | { status: 'unknownWorkshop' }
  | { status: 'gone'; organizationId: string }
  | { status: 'expired'; organizationId: string }
  | { status: 'open'; organizationId: string; shared: T }

export const lookUpShareLink = cache(
  async (
    kind: ShareKind,
    orgParam: string,
    token: string
  ): Promise<ShareLinkLookup<SharedDocument>> => {
    const org = await resolvePortalOrg(orgParam)
    if (!org) return { status: 'unknownWorkshop' }
    const shared = await findSharedDocument(kind, token, org.id)
    if (!shared) return { status: 'gone', organizationId: org.id }
    if (!shared.open) return { status: 'expired', organizationId: org.id }
    return { status: 'open', organizationId: org.id, shared }
  }
)
