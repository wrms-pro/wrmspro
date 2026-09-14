'use server'

import { randomUUID } from 'crypto'
import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { withAuth } from '@/lib/with-auth'
import { sendInvitationSchema } from '../Schema/teamSchema'
import { sendOrgMail, getOrgFromAddress } from '@/lib/email'
import { wrapEmail, emailButton } from '@/lib/email-layout'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { revalidatePath } from 'next/cache'
import { demoGuard } from '@/lib/demo'
import { escapeHtml } from '@/lib/escape-html'

export async function sendInvitation(input: unknown) {
  return withAuth(
    async ({ userId, organizationId }) => {
      demoGuard()
      const data = sendInvitationSchema.parse(input)

      const membership = await db.organizationMember.findFirst({
        where: { userId, organizationId },
        include: { organization: true },
      })
      if (!membership) throw new Error("You don't belong to an organization")

      // Not redundant with requiredPermissions above, which cannot be satisfied
      // by a custom role at all: `manage settings` is not offered in the role
      // editor, so the only ways past it are owner, admin, an isAdmin role, or
      // the UNASSIGNED_MEMBER_ACCESS fail-open -- and that last one is the
      // default state of every new member.
      //
      // Without this line a plain member could call this action directly (server
      // actions are endpoints, not UI affordances) with role: "admin", which the
      // schema accepts, and become an administrator by accepting from a second
      // account. Every sibling action in this directory carries the same check;
      // teamActions.inviteMember, the other path that creates an invitation,
      // refuses members in exactly these words.
      if (membership.role === 'member') throw new Error('Only owners and admins can invite members')

      // Check for existing pending invitation
      const existing = await db.teamInvitation.findFirst({
        where: {
          email: data.email,
          organizationId,
          status: 'pending',
        },
      })
      if (existing) throw new Error('An invitation has already been sent to this email')

      // Remove any stale (cancelled/accepted/expired) invitations so the unique constraint doesn't block re-invites
      await db.teamInvitation.deleteMany({
        where: {
          email: data.email,
          organizationId,
          status: { not: 'pending' },
        },
      })

      // Create invitation with 7-day expiry
      const token = randomUUID()
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

      // Validate and look up custom role name if roleId is provided
      let customRoleName: string | undefined
      if (data.roleId) {
        const customRole = await withTenant(organizationId, (tx) =>
          tx.role.findFirst({
            where: { id: data.roleId, organizationId },
            select: { name: true },
          })
        )
        if (!customRole) throw new Error('Role not found')
        customRoleName = customRole.name
      }

      const invitation = await db.teamInvitation.create({
        data: {
          email: data.email,
          role: data.role,
          token,
          expiresAt,
          organizationId,
          invitedById: userId,
          roleId: data.roleId,
        },
      })

      const from = await getOrgFromAddress(organizationId)

      const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
      const signupUrl = `${baseUrl}/auth/sign-up?invite=${token}`

      const roleLabel = customRoleName || data.role

      try {
        await sendOrgMail(organizationId, {
          from,
          to: data.email,
          subject: `You've been invited to join ${membership.organization.name} on WRMS Pro`,
          html: wrapEmail(
            `
              <h2>Team Invitation</h2>
              <p>You've been invited to join <strong>${escapeHtml(membership.organization.name)}</strong> on WRMS Pro as a <strong>${escapeHtml(roleLabel)}</strong>.</p>
              <p>Click the button below to create your account and join the team:</p>
              <div style="text-align: center;">
                ${emailButton('Accept Invitation', signupUrl)}
              </div>
              <p style="color: #6b7280; font-size: 14px;">This invitation expires in 7 days.</p>
              <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 16px 0;" />
              <p style="color: #6b7280; font-size: 12px;">
                If the button doesn't work, copy and paste this URL into your browser:<br/>
                <a href="${signupUrl}" style="color: #6b7280;">${signupUrl}</a>
              </p>
            `,
            {
              headerText: 'You have a new invite',
              workshopName: membership.organization.name,
              previewText: `You've been invited to join ${membership.organization.name} as a ${roleLabel}.`,
              hideFooter: true, // The workshop footer might not be relevant for a raw invite
            }
          ),
        })
      } catch (emailError) {
        // Roll back the invitation record so the admin can retry
        await db.teamInvitation.delete({ where: { id: invitation.id } })
        throw new Error('Failed to send invitation email. Please try again.')
      }

      revalidatePath('/settings/team')
      return { invited: true, pending: true, email: data.email, role: data.role }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'team.sendInvitation',
        entity: 'TeamInvitation',
        details: { key: 'team_sendInvitation', params: { email: result.email, role: result.role } },
        metadata: { email: result.email, role: result.role },
      }),
    }
  )
}
