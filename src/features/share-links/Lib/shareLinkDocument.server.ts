/* Ported & adapted for WRMS Pro from TorqVoice (Elastic License 2.0) */
import 'server-only'

import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import {
  isShareExpired,
  type ShareExpiry,
  type ShareExpiryRule,
  shareExpiry,
  type ShareKind,
} from '@/lib/share-expiry'
import {
  INVOICE_PAYMENT_COLUMNS,
  loadShareExpiryContext,
  SHARE_FACT_COLUMNS,
  shareFacts,
} from '@/lib/share-link.server'
import { withTenant } from '@/lib/tenant-db'
import { addZonedDays, zonedDateInput } from '@/lib/timezone'
import type { ShareExpiryView } from '../Schema/shareLinkSchema'

export const SHARE_KIND_SUBJECT: Record<ShareKind, PermissionSubject> = {
  invoice: PermissionSubject.SERVICES,
  quote: PermissionSubject.QUOTES,
  inspection: PermissionSubject.INSPECTIONS,
}

export const SHARE_KIND_ENTITY: Record<ShareKind, string> = {
  invoice: 'ServiceRecord',
  quote: 'Quote',
  inspection: 'Inspection',
}

export function shareKindPermission(kind: ShareKind, action: PermissionAction) {
  return [{ action, subject: SHARE_KIND_SUBJECT[kind] }]
}

export function toExpiryView(
  expiry: ShareExpiry,
  rule: ShareExpiryRule,
  timeZone: string,
  now: Date = new Date()
): ShareExpiryView {
  const at = expiry.kind === 'date' ? expiry.at : null
  const start = at && at > now ? at : addZonedDays(now, 30, timeZone)
  return {
    kind: expiry.kind,
    source: expiry.source,
    at: at ? at.toISOString() : null,
    expired: isShareExpired(expiry, now),
    rule,
    dateInput: zonedDateInput(start, timeZone),
  }
}

export interface ShareLinkTarget {
  id: string
  hasLink: boolean
  path: string
  expiry: ShareExpiry
  rule: ShareExpiryRule
  timeZone: string
}

export async function loadShareLinkTarget(
  kind: ShareKind,
  id: string,
  organizationId: string
): Promise<ShareLinkTarget | null> {
  const context = await loadShareExpiryContext(organizationId)
  const rule = context.rules[kind]
  const where = { id, organizationId }

  return withTenant(organizationId, async (tx) => {
    if (kind === 'invoice') {
      const row = await tx.serviceRecord.findFirst({
        where,
        select: {
          id: true,
          publicToken: true,
          invoice: { select: { publicToken: true } },
          vehicleId: true,
          ...SHARE_FACT_COLUMNS,
          ...INVOICE_PAYMENT_COLUMNS,
        },
      })
      if (!row) return null
      return {
        id: row.id,
        hasLink: Boolean(row.publicToken || row.invoice?.publicToken),
        path: row.vehicleId ? `/vehicles/${row.vehicleId}/service/${row.id}` : `/sales/${row.id}`,
        expiry: shareExpiry(shareFacts(row, row), rule, context.timeZone),
        rule,
        timeZone: context.timeZone,
      }
    }

    if (kind === 'quote') {
      const row = await tx.quote.findFirst({
        where,
        select: { id: true, publicToken: true, ...SHARE_FACT_COLUMNS },
      })
      if (!row) return null
      return {
        id: row.id,
        hasLink: Boolean(row.publicToken),
        path: `/quotes/${row.id}`,
        expiry: shareExpiry(shareFacts(row), rule, context.timeZone),
        rule,
        timeZone: context.timeZone,
      }
    }

    const row = await tx.inspection.findFirst({
      where,
      select: { id: true, publicToken: true, ...SHARE_FACT_COLUMNS },
    })
    if (!row) return null
    return {
      id: row.id,
      hasLink: Boolean(row.publicToken),
      path: `/inspections/${row.id}`,
      expiry: shareExpiry(shareFacts(row), rule, context.timeZone),
      rule,
      timeZone: context.timeZone,
    }
  })
}

export interface ShareLinkColumnWrite {
  shareNeverExpires: boolean
  shareExpiresAt: Date | null
  shareRenewedAt?: Date | null
}

export async function writeShareLinkColumns(
  kind: ShareKind,
  id: string,
  organizationId: string,
  data: ShareLinkColumnWrite
): Promise<void> {
  await withTenant(organizationId, async (tx) => {
    const where = { id, organizationId }
    if (kind === 'invoice') {
      await tx.serviceRecord.updateMany({ where, data })
    } else if (kind === 'quote') {
      await tx.quote.updateMany({ where, data })
    } else {
      await tx.inspection.updateMany({ where, data })
    }
  })
}
