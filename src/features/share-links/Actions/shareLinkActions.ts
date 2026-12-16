'use server'

import { withAuth, type ActionResult } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { revalidatePath } from 'next/cache'
import { logAudit } from '@/lib/audit'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { FRESH_SHARE_LINK } from '@/lib/share-expiry'

export interface ShareLinkSettings {
  defaultExpiryDays: number
  requireTermsAcceptance: boolean
  allowCustomerPdfDownload: boolean
  showConditionMapOnShare: boolean
}

const SETTING_PREFIX = 'share_links.'

/**
 * Reads share link security and visibility settings.
 */
export async function getShareLinkSettings(): Promise<ActionResult<ShareLinkSettings>> {
  return withAuth(async ({ organizationId }) => {
    return withTenant(organizationId, async (tx) => {
      const settings = await tx.appSetting.findMany({
        where: {
          organizationId,
          key: { startsWith: SETTING_PREFIX },
        },
      })

      const map = new Map(settings.map((s) => [s.key, s.value]))

      return {
        defaultExpiryDays: parseInt(map.get(`${SETTING_PREFIX}expiry_days`) || '30', 10),
        requireTermsAcceptance: map.get(`${SETTING_PREFIX}require_terms`) === 'true',
        allowCustomerPdfDownload: map.get(`${SETTING_PREFIX}allow_pdf`) !== 'false',
        showConditionMapOnShare: map.get(`${SETTING_PREFIX}show_condition_map`) !== 'false',
      }
    })
  })
}

/**
 * Updates share link settings.
 */
export async function updateShareLinkSettings(data: Partial<ShareLinkSettings>) {
  return withAuth(
    async ({ organizationId, userId }) => {
      return withTenant(organizationId, async (tx) => {
        const updates: Array<{ key: string; value: string }> = []

        if (data.defaultExpiryDays !== undefined) {
          updates.push({
            key: `${SETTING_PREFIX}expiry_days`,
            value: String(data.defaultExpiryDays),
          })
        }
        if (data.requireTermsAcceptance !== undefined) {
          updates.push({
            key: `${SETTING_PREFIX}require_terms`,
            value: String(data.requireTermsAcceptance),
          })
        }
        if (data.allowCustomerPdfDownload !== undefined) {
          updates.push({
            key: `${SETTING_PREFIX}allow_pdf`,
            value: String(data.allowCustomerPdfDownload),
          })
        }
        if (data.showConditionMapOnShare !== undefined) {
          updates.push({
            key: `${SETTING_PREFIX}show_condition_map`,
            value: String(data.showConditionMapOnShare),
          })
        }

        for (const u of updates) {
          await tx.appSetting.upsert({
            where: { organizationId_key: { organizationId, key: u.key } },
            update: { value: u.value },
            create: { organizationId, userId, key: u.key, value: u.value },
          })
        }

        await logAudit(
          { userId, organizationId },
          {
            action: 'share_links.settings.update',
            message: 'Updated public customer share link settings',
            metadata: { details: data },
          }
        )

        revalidatePath('/settings/share-links')
        return { success: true }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
    }
  )
}

/**
 * Revokes a public customer share link by setting publicToken to null in the tenant table.
 * Immediately terminates all public access to the target quote, invoice, or service record.
 */
export async function revokeShareLink(
  entityType: 'invoice' | 'quote' | 'serviceRecord' | 'inspection',
  entityId: string
): Promise<ActionResult<{ success: boolean }>> {
  return withAuth(
    async ({ organizationId, userId }) => {
      return withTenant(organizationId, async (tx) => {
        if (entityType === 'invoice') {
          await tx.invoice.updateMany({
            where: { id: entityId, organizationId },
            data: { publicToken: null },
          })
          await tx.serviceRecord.updateMany({
            where: { invoice: { id: entityId }, organizationId },
            data: { publicToken: null, sharedAt: null, ...FRESH_SHARE_LINK },
          })
        } else if (entityType === 'quote') {
          await tx.quote.updateMany({
            where: { id: entityId, organizationId },
            data: { publicToken: null, sharedAt: null, ...FRESH_SHARE_LINK },
          })
        } else if (entityType === 'serviceRecord') {
          await tx.serviceRecord.updateMany({
            where: { id: entityId, organizationId },
            data: { publicToken: null, sharedAt: null, ...FRESH_SHARE_LINK },
          })
        } else if (entityType === 'inspection') {
          await tx.inspection.updateMany({
            where: { id: entityId, organizationId },
            data: { publicToken: null, sharedAt: null, ...FRESH_SHARE_LINK },
          })
        }

        await logAudit(
          { userId, organizationId },
          {
            action: 'share_links.revoke',
            message: `Revoked public share link for ${entityType} ${entityId}`,
            metadata: { entityType, entityId },
          }
        )

        return { success: true }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
    }
  )
}
