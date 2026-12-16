'use server'

import { revalidatePath } from 'next/cache'
import { auditDetails } from '@/lib/audit'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { withTenant } from '@/lib/tenant-db'
import { withAuth } from '@/lib/with-auth'
import { STANDARD_ROLE_PRESETS } from '../Lib/standardRoles'

/**
 * Seeds the standard workshop roles (Bookkeeper, Service advisor, Technician)
 * idempotently without overwriting or altering existing custom roles.
 */
export async function createStandardRoles() {
  return withAuth(
    async ({ organizationId, role, isSuperAdmin }) =>
      withTenant(organizationId, async (tx) => {
        if (!isSuperAdmin && role !== 'owner' && role !== 'admin') {
          throw new Error('Only owners and admins can create standard roles')
        }

        const existing = await tx.role.findMany({
          where: {
            organizationId,
            name: { in: STANDARD_ROLE_PRESETS.map((r) => r.name) },
          },
          select: { name: true },
          take: 20,
        })
        const existingNames = new Set(existing.map((r) => r.name))
        const created: string[] = []

        for (const preset of STANDARD_ROLE_PRESETS) {
          if (existingNames.has(preset.name)) continue
          await tx.role.create({
            data: {
              name: preset.name,
              organizationId,
              isAdmin: false,
              permissions: {
                create: preset.permissions.map((p) => ({
                  action: p.action,
                  subject: p.subject,
                })),
              },
            },
          })
          created.push(preset.name)
        }

        revalidatePath('/settings/roles')
        revalidatePath('/settings/team')
        return { created }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'role.createStandard',
        entity: 'Role',
        details: auditDetails('role_standard_seed', { count: result.created.length }),
        metadata: { created: result.created },
      }),
    }
  )
}
