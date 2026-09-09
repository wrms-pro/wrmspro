'use server'

import { cookies } from 'next/headers'
import { db } from '@/lib/db'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import {
  createOrganizationSchema,
  inviteMemberSchema,
  updateMemberRoleSchema,
} from '../Schema/teamSchema'
import { revalidatePath } from 'next/cache'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { getFeatures, getMaxOrganizations, isCloudMode, FeatureGatedError } from '@/lib/features'
import { startTrial } from '@/lib/trial'
import { demoGuard } from '@/lib/demo'

export async function getOrganization() {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        // Find org where user is a member
        const membership = await tx.organizationMember.findFirst({
          where: { userId, organizationId },
          include: {
            organization: {
              include: {
                members: {
                  orderBy: { role: 'asc' },
                  include: {
                    customRole: { select: { id: true, name: true } },
                  },
                },
              },
            },
          },
        })

        if (!membership) return null

        // Look up user details for each member
        const memberUserIds = membership.organization.members.map((m) => m.userId)
        const users = await db.user.findMany({
          where: { id: { in: memberUserIds } },
          select: { id: true, name: true, email: true },
        })
        const userMap = new Map(users.map((u) => [u.id, u]))

        const membersWithUsers = membership.organization.members.map((m) => ({
          id: m.id,
          role: m.role,
          roleId: m.roleId,
          customRoleName: m.customRole?.name || null,
          user: userMap.get(m.userId) || { id: m.userId, name: 'Unknown', email: '' },
        }))

        return {
          organization: {
            id: membership.organization.id,
            name: membership.organization.name,
            members: membersWithUsers,
          },
          currentRole: membership.role,
        }
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

export async function createOrganization(input: unknown) {
  return withAuth(
    // Not wrapped: this creates the organisation, so there is no tenant to
    // declare yet. Every query below is either global or names the row it has
    // just made.
    async ({ userId }) => {
      // A visitor-created org survives the per-org demo reset and hijacks the
      // shared demo user's active-org cookie for every later visitor.
      demoGuard()
      const data = createOrganizationSchema.parse(input)

      if (isCloudMode()) {
        const ownedCount = await db.organizationMember.count({
          where: { userId, role: 'owner' },
        })
        const maxOrgs = await getMaxOrganizations(userId)

        if (ownedCount >= maxOrgs) {
          throw new Error(
            `You have reached the maximum number of organizations (${maxOrgs}) for your plan. Upgrade to create more.`
          )
        }
      }

      // A plain transaction, not withTenant: the organisation does not exist
      // until the first statement in it, so there is nothing to declare.
      const org = await db.$transaction(async (tx) => {
        // tx, not db. These two ran on the pool rather than in the transaction
        // that wraps them, so a failure between them left an organisation with
        // no owner: invisible to everyone, deleted by nothing, and still
        // counted against the plan's organisation limit.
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

        await startTrial(tx, created.id)

        return created
      })

      // Auto-switch to the newly created organization
      const cookieStore = await cookies()
      cookieStore.set('active-org-id', org.id, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
      })

      revalidatePath('/settings/team')
      return org
    },
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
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

export async function inviteMember(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        // sendInvitation, the other way into this, is already guarded.
        // Inviting users is the second item on the demo block list, and it
        // sends real email from a public instance.
        demoGuard()
        const data = inviteMemberSchema.parse(input)

        // Find caller's org and verify they are owner/admin
        const membership = await tx.organizationMember.findFirst({
          where: { userId, organizationId },
          include: { organization: true },
        })

        if (!membership) throw new Error("You don't belong to an organization")
        if (membership.role === 'member')
          throw new Error('Only owners and admins can invite members')

        const features = await getFeatures(organizationId)
        const memberCount = await tx.organizationMember.count({ where: { organizationId } })
        if (memberCount >= features.maxUsers) {
          throw new FeatureGatedError(
            'maxUsers',
            'Team member limit reached. Upgrade your plan to add more members.'
          )
        }

        // Find user by email
        const invitedUser = await db.user.findFirst({
          where: { email: data.email },
        })
        if (!invitedUser) return { invited: false, userNotFound: true }

        // Check if already a member of this org
        const existingMembership = await tx.organizationMember.findFirst({
          where: { userId: invitedUser.id, organizationId },
        })
        if (existingMembership) {
          throw new Error('This user is already a member')
        }

        // Same check assignRole and sendInvitation already make. A roleId is a
        // permission set, and one belonging to another organisation has no meaning
        // here beyond whatever access it happens to grant.
        if (data.roleId) {
          const role = await tx.role.findFirst({
            where: { id: data.roleId, organizationId },
            select: { id: true },
          })
          if (!role) throw new Error('Role not found')
        }

        await tx.organizationMember.create({
          data: {
            userId: invitedUser.id,
            organizationId,
            role: data.role,
            roleId: data.roleId,
          },
        })

        revalidatePath('/settings/team')
        return { invited: true, email: data.email, role: data.role }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) =>
        result.invited
          ? {
              action: 'team.invite',
              entity: 'OrganizationMember',
              message: `Invited ${result.email} as ${result.role}`,
              metadata: { email: result.email, role: result.role },
            }
          : null,
    }
  )
}

export async function updateMemberRole(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        demoGuard()
        const data = updateMemberRoleSchema.parse(input)

        const membership = await tx.organizationMember.findFirst({
          where: { userId, organizationId },
        })
        if (!membership) throw new Error("You don't belong to an organization")
        if (membership.role !== 'owner') throw new Error('Only the owner can change roles')

        const target = await tx.organizationMember.findFirst({
          where: { id: data.memberId, organizationId },
        })
        if (!target) throw new Error('Member not found')
        if (target.role === 'owner') throw new Error("Cannot change the owner's role")

        await tx.organizationMember.update({
          where: { id: data.memberId },
          data: { role: data.role },
        })

        revalidatePath('/settings/team')
        return { updated: true, memberId: data.memberId, role: data.role }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'team.updateRole',
        entity: 'OrganizationMember',
        entityId: result.memberId,
        details: { key: 'team_updateRole', params: { role: result.role } },
        metadata: { memberId: result.memberId, role: result.role },
      }),
    }
  )
}

export async function removeMember(memberId: string) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        demoGuard()
        const membership = await tx.organizationMember.findFirst({
          where: { userId, organizationId },
        })
        if (!membership) throw new Error("You don't belong to an organization")
        if (membership.role === 'member')
          throw new Error('Only owners and admins can remove members')

        const target = await tx.organizationMember.findFirst({
          where: { id: memberId, organizationId },
        })
        if (!target) throw new Error('Member not found')
        if (target.role === 'owner') throw new Error('Cannot remove the owner')
        if (target.userId === userId) throw new Error('Cannot remove yourself')

        await tx.organizationMember.delete({ where: { id: memberId } })

        revalidatePath('/settings/team')
        return { removed: true, memberId }
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'team.removeMember',
        entity: 'OrganizationMember',
        entityId: result.memberId,
        details: { key: 'team_removeMember', params: { id: result.memberId } },
        metadata: { memberId: result.memberId },
      }),
    }
  )
}
