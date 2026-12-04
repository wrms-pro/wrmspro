'use server'

import { revalidatePath } from 'next/cache'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { demoGuard } from '@/lib/demo'
import { captureInvoiceSnapshot } from '@/lib/document-lock.server'
import type { Prisma } from '@prisma/client'

const LEGACY_UNLOCKED_WHERE = (organizationId: string): Prisma.ServiceRecordWhereInput => ({
  organizationId,
  lockedAt: null,
  OR: [
    { sentAt: { not: null } },
    { sharedAt: { not: null } },
    { manuallyPaid: true },
    { payments: { some: {} } },
  ],
})

const LOCKED_OR_ISSUED_WHERE = (organizationId: string): Prisma.ServiceRecordWhereInput => ({
  organizationId,
  OR: [{ lockedAt: { not: null } }, { issuedAt: { not: null } }],
})

const BATCH_LIMIT = 100

/**
 * Counts sent/shared/paid invoices created before document locking was enabled
 * that do not yet have a locked design snapshot.
 */
export async function countLegacySentInvoices() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, (tx) =>
        tx.serviceRecord.count({ where: LEGACY_UNLOCKED_WHERE(organizationId) })
      ),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
      readOnly: true,
    }
  )
}

/**
 * Locks previously sent/shared/paid invoices with the workshop's current design,
 * letterhead, and member signature snapshot without changing any financial totals.
 */
export async function lockLegacySentInvoices() {
  return withAuth(
    async ({ organizationId, userId }) => {
      demoGuard()
      return withTenant(organizationId, async (tx) => {
        const batch = await tx.serviceRecord.findMany({
          where: LEGACY_UNLOCKED_WHERE(organizationId),
          select: { id: true },
          orderBy: { createdAt: 'asc' },
          take: BATCH_LIMIT,
        })

        let locked = 0
        const now = new Date()
        for (const rec of batch) {
          await captureInvoiceSnapshot(tx, rec.id, organizationId, userId)
          await tx.serviceRecord.update({
            where: { id: rec.id },
            data: {
              lockedAt: now,
              lockedById: userId,
            },
          })
          locked += 1
        }

        const remaining = await tx.serviceRecord.count({
          where: LEGACY_UNLOCKED_WHERE(organizationId),
        })

        revalidatePath('/settings/invoice')
        return { locked, remaining }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'settings.lockLegacyInvoices',
        entity: 'ServiceRecord',
        details: { key: 'settings_lockLegacyInvoices', params: { count: result.locked } },
        metadata: { locked: result.locked, remaining: result.remaining },
      }),
    }
  )
}

/**
 * Counts invoices that are currently locked or issued with a frozen design.
 */
export async function countLockedInvoices() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, (tx) =>
        tx.serviceRecord.count({ where: LOCKED_OR_ISSUED_WHERE(organizationId) })
      ),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
      readOnly: true,
    }
  )
}

/**
 * Updates the visual design snapshot on already-locked/issued invoices without
 * touching any financial columns, line items, taxes, numbers, or dates.
 */
export async function reapplyDesignToLockedInvoices() {
  return withAuth(
    async ({ organizationId }) => {
      demoGuard()
      return withTenant(organizationId, async (tx) => {
        const [defaultDesign, layoutSettings, records] = await Promise.all([
          tx.documentDesign.findFirst({
            where: { organizationId, documentType: 'invoice', isDefault: true },
            orderBy: { updatedAt: 'desc' },
          }),
          tx.appSetting.findMany({
            where: {
              organizationId,
              key: {
                in: [
                  'invoice.layoutConfig',
                  'invoice.primaryColor',
                  'invoice.fontFamily',
                  'invoice.showLogo',
                  'invoice.showCompanyName',
                  'invoice.headerStyle',
                ],
              },
            },
          }),
          tx.serviceRecord.findMany({
            where: LOCKED_OR_ISSUED_WHERE(organizationId),
            select: { id: true, issuedDesignSnapshotId: true, issuedData: true },
            orderBy: { createdAt: 'desc' },
            take: BATCH_LIMIT,
          }),
        ])

        const map: Record<string, string> = {}
        for (const s of layoutSettings) map[s.key] = s.value

        const currentVisualConfig = defaultDesign
          ? {
              name: defaultDesign.name,
              sections: defaultDesign.sections,
              showWarranty: defaultDesign.showWarranty,
              showConditionMap: defaultDesign.showConditionMap,
              customCss: defaultDesign.customCss,
              reappliedAt: new Date().toISOString(),
            }
          : {
              layoutConfig: map['invoice.layoutConfig'] ?? null,
              primaryColor: map['invoice.primaryColor'] || '#d97706',
              fontFamily: map['invoice.fontFamily'] || 'Helvetica',
              showLogo: map['invoice.showLogo'] !== 'false',
              showCompanyName: map['invoice.showCompanyName'] !== 'false',
              headerStyle: map['invoice.headerStyle'] || 'standard',
              reappliedAt: new Date().toISOString(),
            }

        let updated = 0
        for (const rec of records) {
          const newSnap = await tx.documentDesignSnapshot.create({
            data: {
              organizationId,
              designId: defaultDesign?.id ?? null,
              documentId: rec.id,
              documentType: 'invoice',
              config: currentVisualConfig as Prisma.InputJsonValue,
            },
          })
          const existingIssuedData =
            rec.issuedData && typeof rec.issuedData === 'object' && !Array.isArray(rec.issuedData)
              ? (rec.issuedData as Record<string, unknown>)
              : {}

          await tx.serviceRecord.update({
            where: { id: rec.id },
            data: {
              issuedDesignSnapshotId: newSnap.id,
              issuedData: {
                ...existingIssuedData,
                designReappliedAt: new Date().toISOString(),
              } as Prisma.InputJsonValue,
            },
          })
          updated += 1
        }

        revalidatePath('/settings/invoice')
        return { updated }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'settings.reapplyDesignLockedInvoices',
        entity: 'ServiceRecord',
        details: {
          key: 'settings_reapplyDesignLockedInvoices',
          params: { count: result.updated },
        },
        metadata: { updated: result.updated },
      }),
    }
  )
}
