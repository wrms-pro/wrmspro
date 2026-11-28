'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { logAudit } from '@/lib/audit'
import { revalidatePath } from 'next/cache'

/**
 * Saves or updates a member's digital touch signature.
 */
export async function saveMemberSignature(signatureData: string) {
  return withAuth(async ({ organizationId, userId }) => {
    return withTenant(organizationId, async (tx) => {
      const sig = await tx.memberSignature.upsert({
        where: {
          organizationId_memberId: { organizationId, memberId: userId },
        },
        update: { signatureData },
        create: {
          organizationId,
          memberId: userId,
          signatureData,
        },
      })

      await logAudit(
        { userId, organizationId },
        {
          action: 'signature.save',
          message: `Saved digital touch signature for member ${userId}`,
          metadata: { memberId: userId },
        }
      )

      revalidatePath('/settings/team')
      return { success: true, id: sig.id }
    })
  })
}

/**
 * Retrieves the current member's signature.
 */
export async function getMemberSignature(memberId?: string) {
  return withAuth(async ({ organizationId, userId }) => {
    return withTenant(organizationId, async (tx) => {
      const targetId = memberId || userId
      return tx.memberSignature.findUnique({
        where: {
          organizationId_memberId: { organizationId, memberId: targetId },
        },
      })
    })
  })
}

/**
 * Deletes the member's signature.
 */
export async function deleteMemberSignature() {
  return withAuth(async ({ organizationId, userId }) => {
    return withTenant(organizationId, async (tx) => {
      await tx.memberSignature.deleteMany({
        where: { organizationId, memberId: userId },
      })

      await logAudit(
        { userId, organizationId },
        {
          action: 'signature.delete',
          message: `Deleted digital signature for member ${userId}`,
          metadata: { memberId: userId },
        }
      )

      revalidatePath('/settings/team')
      return { success: true }
    })
  })
}
