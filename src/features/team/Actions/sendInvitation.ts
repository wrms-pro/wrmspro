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
import { getFeatures, FeatureGatedError } from '@/lib/features'
import { logger } from '@/lib/logger'

const log = logger.child({ component: 'team-invite' })

/**
 * Why an invitation email did not go, in words an owner can act on. The
 * common case in production is Amazon SES in sandbox mode, which refuses any
 * recipient that has not been verified in the AWS account.
 */
function describeEmailFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (/not verified|sandbox/i.test(message)) {
    return 'The email service can currently only deliver to pre-approved addresses, so this invitation email was not sent.'
  }
  if (/not configured/i.test(message)) {
    return 'Email sending is not configured, so this invitation email was not sent.'
  }
  return 'The invitation email could not be sent.'
}
import { appUrl } from '@/lib/app-url'
import { renderEmailTemplate } from '@/features/email/Lib/emailTemplates'
import { loadEmailTemplate } from '@/features/email/Lib/loadEmailTemplate'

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

      // The plan's seat limit, counting invitations still out: each one can
      // become a member. This check lived in the removed direct-add action.
      const features = await getFeatures(organizationId)
      const [memberCount, pendingCount] = await Promise.all([
        db.organizationMember.count({ where: { organizationId } }),
        db.teamInvitation.count({
          where: { organizationId, status: 'pending', expiresAt: { gt: new Date() } },
        }),
      ])
      if (memberCount + pendingCount >= features.maxUsers) {
        throw new FeatureGatedError(
          'maxUsers',
          'Team member limit reached. Upgrade your plan to add more members.'
        )
      }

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

      // appUrl, not the raw env var: NEXT_PUBLIC_APP_URL carries a trailing
      // slash in production, which produced "//auth/sign-up" links. The
      // sign-up page sends someone who is already signed in straight to the
      // acceptance screen.
      const signupUrl = appUrl(`/auth/sign-up?invite=${token}`)

      const roleLabel = customRoleName || data.role

      let emailError: string | null = null
      try {
        // The workshop's "Team invitation" template. The Accept button, the
        // expiry line and the copy-paste URL below stay automatic.
        const wording = renderEmailTemplate(
          await loadEmailTemplate(organizationId, 'teamInvitation'),
          { companyName: membership.organization.name, role: roleLabel, link: signupUrl }
        )
        await sendOrgMail(organizationId, {
          from,
          to: data.email,
          subject: wording.subject,
          html: wrapEmail(
            `
              <h2>Team Invitation</h2>
              ${wording.html}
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
      } catch (error) {
        // The invitation is kept. It used to be deleted here, which made an
        // email outage (SES sandbox rejected every unverified recipient) a
        // total outage of inviting: nothing reached the pending list, where
        // the owner can copy the link and send it another way. Now the owner
        // gets the link and the reason instead of "please try again".
        emailError = describeEmailFailure(error)
        log.warn('invitation email not sent; invitation kept for manual sharing', {
          invitationId: invitation.id,
          reason: error instanceof Error ? error.message : String(error),
        })
      }

      revalidatePath('/settings/team')
      return {
        invited: true,
        pending: true,
        email: data.email,
        role: data.role,
        emailSent: emailError === null,
        emailError,
        // Only when the email did not go: the owner shares it themselves.
        inviteUrl: emailError === null ? undefined : signupUrl,
      }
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
