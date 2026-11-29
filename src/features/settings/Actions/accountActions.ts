'use server'

import { db } from '@/lib/db'
import { withAuth, type ActionResult } from '@/lib/with-auth'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { z } from 'zod'
import crypto from 'crypto'
import { demoGuard } from '@/lib/demo'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { appUrl } from '@/lib/app-url'
import { escapeHtml } from '@/lib/escape-html'

const requestEmailChangeSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  // Required for accounts that have a password. A session alone is not proof
  // of who is at the keyboard, and the email is how an account is recovered:
  // whoever controls it controls the account.
  currentPassword: z.string().max(128).optional(),
})

/**
 * Request email change with verification.
 * Instead of changing the email immediately, sends a confirmation link
 * to the NEW email address. The user's current email stays unchanged
 * until they click the confirmation link.
 *
 * Security:
 * - The current password is re-entered first, for accounts that have one.
 *   There used to be no second check at all, and an immediate, unconfirmed
 *   `updateEmail` action sat beside this one; any session could call it.
 * - Random opaque token in URL (no user data leaked)
 * - Token hash stored in DB (DB compromise doesn't expose valid tokens)
 * - Timing-safe comparison on verification
 * - Upsert by userId ensures only one pending change per user
 */
export async function requestEmailChange(data: { email: string; currentPassword?: string }) {
  return withAuth(
    async ({ userId }) => {
      demoGuard()
      const parsed = requestEmailChangeSchema.parse(data)

      const credential = await db.account.findFirst({
        where: { userId, providerId: 'credential' },
        select: { id: true },
      })
      if (credential) {
        if (!parsed.currentPassword) {
          throw new Error('Enter your current password to change your email address')
        }
        try {
          await auth.api.verifyPassword({
            body: { password: parsed.currentPassword },
            headers: new Headers(await headers()),
          })
        } catch {
          throw new Error('Your current password is incorrect')
        }
      }

      const existing = await db.user.findFirst({
        where: { email: parsed.email, NOT: { id: userId } },
      })

      if (existing) {
        throw new Error('Email is already in use')
      }

      const user = await db.user.findUnique({
        where: { id: userId },
        select: { name: true, email: true },
      })

      if (!user) throw new Error('User not found')

      // Generate a cryptographically random token
      const token = crypto.randomBytes(32).toString('hex')

      // Store hash of token (so DB leak doesn't expose valid tokens)
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex')

      // Store: identifier for upsert (one pending change per user), value contains hash + email
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000) // 24 hours
      await db.verification.upsert({
        where: { identifier: `email-change:${userId}` },
        create: {
          identifier: `email-change:${userId}`,
          value: JSON.stringify({ tokenHash, email: parsed.email }),
          expiresAt,
        },
        update: {
          value: JSON.stringify({ tokenHash, email: parsed.email }),
          expiresAt,
        },
      })

      // URL contains only the opaque token and userId (no email leaked)
      const confirmUrl = appUrl(`/api/public/confirm-email-change?token=${token}&uid=${userId}`)

      const { sendMail, getFromAddress } = await import('@/lib/email')
      const from = await getFromAddress()

      await sendMail({
        from,
        to: parsed.email,
        subject: 'Confirm your new WRMS Pro email',
        html: `
        <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
          <h2>Email Change Confirmation</h2>
          <p>Hi${user.name ? ` ${escapeHtml(user.name)}` : ''},</p>
          <p>You requested to change your WRMS Pro email to this address. Click the button below to confirm:</p>
          <div style="margin: 24px 0;">
            <a href="${confirmUrl}" style="display: inline-block; padding: 12px 24px; background-color: #171717; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 500;">
              Confirm Email Change
            </a>
          </div>
          <p style="color: #6b7280; font-size: 14px;">If you didn't request this change, you can safely ignore this email.</p>
          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 16px 0;" />
          <p style="color: #6b7280; font-size: 12px;">
            This link will expire in 24 hours. If it doesn't work, copy and paste this URL into your browser:<br/>
            <a href="${confirmUrl}" style="color: #6b7280;">${confirmUrl}</a>
          </p>
        </div>
      `,
      })

      return { sent: true }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      skipSubscriptionCheck: true,
    }
  )
}

import { parseUserAgent, type UserSessionInfo } from '../Lib/userAgent'
export type { UserSessionInfo }

/**
 * List all active sessions for the currently signed-in user.
 * Users only see their own sessions.
 */
export async function listUserSessions(): Promise<ActionResult<UserSessionInfo[]>> {
  return withAuth(
    async ({ userId }) => {
      const currentHeaders = await headers()
      const session = await auth.api.getSession({ headers: new Headers(currentHeaders) })
      const currentToken = session?.session?.token

      const activeSessions = await db.session.findMany({
        where: {
          userId,
          expiresAt: { gt: new Date() },
        },
        orderBy: { updatedAt: 'desc' },
      })

      const formatted: UserSessionInfo[] = activeSessions.map((s) => {
        const { browser, os, deviceType } = parseUserAgent(s.userAgent)
        return {
          id: s.id,
          ipAddress: s.ipAddress,
          userAgent: s.userAgent,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
          expiresAt: s.expiresAt,
          isCurrent: s.token === currentToken,
          browser,
          os,
          deviceType,
        }
      })

      return formatted
    },
    { skipSubscriptionCheck: true, readOnly: true }
  )
}

/**
 * Revoke a specific session for the currently signed-in user.
 * Enforces server-side authorization: user can only revoke their own session.
 */
export async function revokeUserSession(
  sessionId: string
): Promise<ActionResult<{ success: boolean }>> {
  return withAuth(
    async ({ userId }) => {
      demoGuard()

      const targetSession = await db.session.findFirst({
        where: { id: sessionId, userId },
      })

      if (!targetSession) {
        throw new Error('Session not found or not authorized to revoke')
      }

      await db.session.delete({
        where: { id: sessionId },
      })

      return { success: true }
    },
    { skipSubscriptionCheck: true }
  )
}

/**
 * Revoke all other sessions for the currently signed-in user, leaving only the current session.
 */
export async function revokeOtherUserSessions(): Promise<ActionResult<{ count: number }>> {
  return withAuth(
    async ({ userId }) => {
      demoGuard()

      const currentHeaders = await headers()
      const session = await auth.api.getSession({ headers: new Headers(currentHeaders) })
      const currentToken = session?.session?.token

      const result = await db.session.deleteMany({
        where: {
          userId,
          ...(currentToken ? { NOT: { token: currentToken } } : {}),
        },
      })

      return { count: result.count }
    },
    { skipSubscriptionCheck: true }
  )
}
