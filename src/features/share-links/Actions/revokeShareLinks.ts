/* Ported & adapted for WRMS Pro from TorqVoice (Elastic License 2.0) */
'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { auditDetails } from '@/lib/audit'
import { PermissionAction } from '@/lib/permissions'
import { FRESH_SHARE_LINK, SHARE_KINDS } from '@/lib/share-expiry'
import { withTenant } from '@/lib/tenant-db'
import { type ActionResult, withAuth } from '@/lib/with-auth'
import { SHARE_KIND_SUBJECT } from '../Lib/shareLinkDocument.server'
import { MAX_REVOKE_LINKS, shareLinkRefSchema } from '../Schema/shareLinkSchema'

const inputSchema = z.object({ links: z.array(shareLinkRefSchema).min(1).max(MAX_REVOKE_LINKS) })

export async function revokeShareLinks(input: unknown): Promise<ActionResult<{ removed: number }>> {
  const { links } = inputSchema.parse(input)
  const ids = (kind: (typeof SHARE_KINDS)[number]) =>
    links.filter((l) => l.kind === kind).map((l) => l.id)
  const kinds = SHARE_KINDS.filter((kind) => ids(kind).length > 0)

  return withAuth<{ removed: number }>(
    async ({ organizationId }) => {
      const cleared = { publicToken: null, sharedAt: null, ...FRESH_SHARE_LINK }
      const viewed = { viewCount: 0, lastViewedAt: null }
      const shared = (kind: (typeof SHARE_KINDS)[number]) => ({
        id: { in: ids(kind) },
        organizationId,
      })

      const removed = await withTenant(organizationId, async (tx) => {
        const invoiceIds = ids('invoice')
        const [sr, inv, quotes, inspections] = await Promise.all([
          invoiceIds.length > 0
            ? tx.serviceRecord.updateMany({
                where: {
                  ...shared('invoice'),
                  OR: [{ publicToken: { not: null } }, { invoice: { publicToken: { not: null } } }],
                },
                data: { ...cleared, ...viewed },
              })
            : { count: 0 },
          invoiceIds.length > 0
            ? tx.invoice.updateMany({
                where: {
                  serviceRecordId: { in: invoiceIds },
                  organizationId,
                  publicToken: { not: null },
                },
                data: { publicToken: null, ...viewed },
              })
            : { count: 0 },
          ids('quote').length > 0
            ? tx.quote.updateMany({
                where: { ...shared('quote'), publicToken: { not: null } },
                data: { ...cleared, ...viewed },
              })
            : { count: 0 },
          ids('inspection').length > 0
            ? tx.inspection.updateMany({
                where: { ...shared('inspection'), publicToken: { not: null } },
                data: cleared,
              })
            : { count: 0 },
        ])
        return sr.count + (sr.count === 0 ? inv.count : 0) + quotes.count + inspections.count
      })

      revalidatePath('/', 'layout')
      return { removed }
    },
    {
      requiredPermissions: kinds.map((kind) => ({
        action: PermissionAction.UPDATE,
        subject: SHARE_KIND_SUBJECT[kind],
      })),
      audit: ({ result }) =>
        result.removed > 0
          ? {
              action: 'shareLink.revoke',
              entity: 'ShareLink',
              details: auditDetails('share_link_revoke_bulk', { count: result.removed }),
              metadata: { links },
            }
          : null,
    }
  )
}
