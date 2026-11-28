'use server'

import { db } from '@/lib/db'
import { withAuth } from '@/lib/with-auth'
import { isCloudMode } from '@/lib/features'
import { startTrial } from '@/lib/trial'
import { demoGuard } from '@/lib/demo'
import { createOrganizationSchema } from '../Schema/teamSchema'
import { revalidatePath } from 'next/cache'
import { setActiveOrgCookie } from '@/lib/active-org-cookie'

export async function createNewOrganization(input: unknown) {
  return withAuth(
    async ({ userId }) => {
      // A visitor-created org survives the per-org demo reset and hijacks the
      // shared demo user's active-org cookie for every later visitor.
      demoGuard()
      const data = createOrganizationSchema.parse(input)

      if (isCloudMode()) {
        const ownedCount = await db.organizationMember.count({
          where: { userId, role: 'owner' },
        })
        // STRICT SAAS REQUIREMENT: 1 company maximum per user.
        const maxOrgs = 1

        if (ownedCount >= maxOrgs) {
          throw new Error(
            `You have reached the maximum number of organizations (${maxOrgs}). Multiple companies per account are not permitted.`
          )
        }
      }

      const org = await db.$transaction(async (tx) => {
        const created = await tx.organization.create({
          data: { name: data.name },
        })

        await tx.organizationMember.create({
          data: {
            userId,
            organizationId: created.id,
            role: 'owner',
          },
        })

        await startTrial(tx, created.id, undefined, userId)

        return created
      })

      await setActiveOrgCookie(org.id)

      revalidatePath('/')
      return org
    },
    {
      audit: ({ result }) => ({
        action: 'organization.create',
        entity: 'Organization',
        entityId: result.id,
        details: { key: 'organization_create', params: { name: result.name } },
        metadata: { organizationId: result.id },
      }),
    }
  )
}
