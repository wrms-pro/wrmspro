import { betterAuth } from 'better-auth'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { passwordPolicyError } from '@/lib/password-policy'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { nextCookies } from 'better-auth/next-js'
import { twoFactor } from 'better-auth/plugins/two-factor'
import { db } from './db'
import { logAudit } from './audit'
import { isDemoMode } from './demo'
import { isCloudMode } from './features'
import { shouldBootstrapSuperAdmin } from './superadmin-bootstrap'
import { logger } from './logger'
import { generatedEnv } from './env'
import { wrapEmail, emailButton } from '@/lib/email-layout'
import { CLIENT_IP_HEADER } from '@/lib/client-ip'
import { escapeHtml } from '@/lib/escape-html'
import { redactLogText, redactLogValue } from '@/lib/redact-log-text'
import { after } from 'next/server'
import { setSessionCookie } from 'better-auth/cookies'

/**
 * Whether a sign-up arrives through a live invitation addressed to exactly
 * this email.
 *
 * The invitation token rides in the sign-up's callbackURL
 * (`/onboarding?invite=...`, see sign-up-form). An owner invited this address
 * and the person holds the secret link, which is the same proof
 * acceptInvitation already treats as verifying the email. Without this, an
 * invited person was sent to "check your inbox" for a verification email --
 * which, while SES is in sandbox, never arrives, so nobody could join a team.
 */
async function invitationVouchesFor(email: unknown, callbackURL: unknown): Promise<boolean> {
  if (typeof email !== 'string' || typeof callbackURL !== 'string') return false
  let token: string | null = null
  try {
    token = new URL(callbackURL, 'http://local').searchParams.get('invite')
  } catch {
    return false
  }
  if (!token) return false
  const invitation = await db.teamInvitation.findUnique({
    where: { token },
    select: { email: true, status: true, expiresAt: true },
  })
  return (
    !!invitation &&
    invitation.status === 'pending' &&
    invitation.expiresAt > new Date() &&
    invitation.email.trim().toLowerCase() === email.trim().toLowerCase()
  )
}

const log = logger.child({ component: 'auth' })

const rawBaseURL = process.env.NEXT_PUBLIC_APP_URL || generatedEnv.NEXT_PUBLIC_APP_URL

// An origin never carries a trailing slash, and Better Auth compares every
// entry of `trustedOrigins` against the request's origin with `===` -- see
// `matchesOriginPattern` in better-auth/dist/auth/trusted-origins.mjs.
// NEXT_PUBLIC_APP_URL is set to 'https://wrmspro.com.au/', so unnormalised it
// matched no origin at all, not even the apex domain it names.
const baseURL = rawBaseURL?.replace(/\/+$/, '')
const isProduction = baseURL?.startsWith('https://')

/**
 * Trust both spellings of the host, because the deployment serves one and
 * names the other.
 *
 * NEXT_PUBLIC_APP_URL is the apex (wrmspro.com.au) while the site is actually
 * served on www -- the apex 302s there -- so every browser request arrives
 * with `Origin: https://www.wrmspro.com.au` and was rejected.
 *
 * Better Auth validates the origin only for requests carrying cookies, which
 * is why an unauthenticated probe of the same endpoint returns 200 while a
 * real sign-in returns 403 INVALID_ORIGIN. The failure is invisible to
 * anything that is not a browser with a session, so it is worth stating here
 * rather than rediscovering it from the logs a second time.
 *
 * Deriving both spellings from whichever one is configured keeps the check
 * working on either host, and survives someone moving NEXT_PUBLIC_APP_URL
 * between them.
 */
function originVariants(url: string | undefined): string[] {
  if (!url) return []
  try {
    const { protocol, host } = new URL(url)
    const apex = host.replace(/^www\./, '')
    if (apex.startsWith('localhost') || apex.startsWith('127.0.0.1')) {
      const port = host.split(':')[1] || '3000'
      return [`${protocol}//localhost:${port}`, `${protocol}//127.0.0.1:${port}`]
    }
    return [`${protocol}//${apex}`, `${protocol}//www.${apex}`]
  } catch {
    return [url]
  }
}

const trustedOrigins = originVariants(baseURL)

export const auth = betterAuth({
  secret: process.env.BETTER_AUTH_SECRET || generatedEnv.BETTER_AUTH_SECRET,
  baseURL,
  basePath: '/api/public/auth',
  trustedOrigins,
  // Through the app logger, with free text scrubbed: better-auth logs raw
  // database errors, and Prisma's message for a failed insert prints every
  // argument -- for a 2FA row, the encrypted secret and backup codes.
  logger: {
    log: (level, message, ...args) => {
      const fields = args.length ? { details: args.map(redactLogValue) } : undefined
      log[level](redactLogText(message), fields)
    },
  },
  database: prismaAdapter(db, {
    provider: 'postgresql',
  }),
  // The password rule, enforced on every path that sets one. It used to live
  // only in the sign-up form's JavaScript, so the API took any 8+ characters.
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      const field =
        ctx.path === '/sign-up/email'
          ? 'password'
          : ctx.path === '/reset-password' || ctx.path === '/change-password'
            ? 'newPassword'
            : null
      if (!field) return
      const candidate = (ctx.body as Record<string, unknown> | undefined)?.[field]
      if (typeof candidate !== 'string') return
      const problem = passwordPolicyError(candidate)
      if (problem) throw new APIError('BAD_REQUEST', { message: problem })
    }),
    // A sign-up the invitation vouched for is signed in straight away. Sign-up
    // never opens a session while verification is required, and asking the
    // browser to sign in again would need a second single-use Turnstile token.
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== '/sign-up/email') return
      const body = ctx.body as { email?: unknown; callbackURL?: unknown } | undefined
      if (typeof body?.email !== 'string') return
      if (!(await invitationVouchesFor(body.email, body.callbackURL))) return
      const found = await ctx.context.internalAdapter.findUserByEmail(
        body.email.trim().toLowerCase()
      )
      const user = found?.user
      // Only the account this request just created, and only once verified by
      // the hook below -- never an existing account that shares the address.
      if (!user?.emailVerified || Date.now() - new Date(user.createdAt).getTime() > 60_000) return
      const session = await ctx.context.internalAdapter.createSession(user.id)
      if (session) await setSessionCookie(ctx, { session, user })
    }),
  },
  socialProviders: {
    google: {
      clientId: (process.env.GOOGLE_CLIENT_ID || generatedEnv.GOOGLE_CLIENT_ID) as string,
      clientSecret: (process.env.GOOGLE_CLIENT_SECRET ||
        generatedEnv.GOOGLE_CLIENT_SECRET) as string,
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendVerificationEmail: async ({ user, url }) => {
      // Already verified -- by an invitation at sign-up (invitationVouchesFor).
      // Nothing to confirm, and no mail to fail on.
      if (user.emailVerified) return
      // Always send verification email for security reasons
      // The DB setting 'email.verificationRequired' is no longer checked
      // as email verification is now mandatory.

      // Not skipped for a pending invitation. This used to return early on
      // the theory that acceptInvitation would mark the address verified --
      // true only when the person signs up through the invitation link. One
      // who signed up by email without it was sent nothing, could not get a
      // resend (this same callback serves the button), and was redirected to
      // the verify-email page on every request with no way out. A stray
      // verification mail to someone who then joins by invitation is the
      // cheaper mistake.

      // Server-side rate limit: 60 seconds between verification emails per user.
      //
      // A request inside the cooldown is refused out loud. It used to return
      // quietly, so the resend button reported "sent" for a mail that was
      // never attempted. Better Auth swallows (and logs) anything thrown on the
      // sign-up and sign-in paths, so this only reaches the user on an
      // explicit resend -- which is where they need to hear it.
      const cooldownKey = `email-verify-cooldown:${user.id}`
      const existingCooldown = await db.verification.findUnique({
        where: { identifier: cooldownKey },
      })
      if (existingCooldown && existingCooldown.expiresAt > new Date()) {
        throw new APIError('TOO_MANY_REQUESTS', {
          message:
            'A verification email was sent less than a minute ago. Please wait before requesting another.',
        })
      }

      const { sendMail, getFromAddress } = await import('@/lib/email')
      const from = await getFromAddress()
      const startedAt = Date.now()

      try {
        await sendMail({
          from,
          to: user.email,
          subject: 'Verify your WRMS Pro email',
          html: wrapEmail(
            `
              <h2>Email Verification</h2>
              <p>Hi${user.name ? ` ${escapeHtml(user.name)}` : ''},</p>
              <p>Please verify your email address by clicking the button below:</p>
              <div style="text-align: center;">
                ${emailButton('Verify Email', url)}
              </div>
              <p style="color: #6b7280; font-size: 14px;">If you didn't create an account, you can safely ignore this email.</p>
              <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 16px 0;" />
              <p style="color: #6b7280; font-size: 12px;">
                If the button doesn't work, copy and paste this URL into your browser:<br/>
                <a href="${url}" style="color: #6b7280;">${url}</a>
              </p>
            `,
            {
              headerText: 'Welcome to WRMS Pro',
              previewText: 'Please verify your email address to get started.',
              hideFooter: true,
            }
          ),
        })
      } catch (error) {
        // Logged with the provider's own message (an SES sandbox rejection
        // reads "Email address is not verified") and rethrown, so an explicit
        // resend fails visibly instead of claiming success. No cooldown is
        // recorded for a mail that did not go.
        log.error('Could not send verification email', {
          err: error,
          durationMs: Date.now() - startedAt,
        })
        throw new APIError('INTERNAL_SERVER_ERROR', {
          message:
            'We could not send the verification email. Please try again shortly or contact support.',
        })
      }
      log.info('Verification email sent', { userId: user.id, durationMs: Date.now() - startedAt })

      await db.verification.upsert({
        where: { identifier: cooldownKey },
        create: {
          identifier: cooldownKey,
          value: '1',
          expiresAt: new Date(Date.now() + 60_000),
        },
        update: {
          expiresAt: new Date(Date.now() + 60_000),
        },
      })
    },
    // An unverified user who signs in is sent a fresh link (subject to the
    // cooldown above). Before, sign-in answered EMAIL_NOT_VERIFIED and nothing
    // else, so someone whose first mail never arrived had no way forward.
    sendOnSignIn: true,
    // Clicking the link signs the user in and lands them in the app:
    // REGISTER -> VERIFY -> SESSION -> APP, rather than a verified account
    // looking at the marketing homepage, logged out.
    autoSignInAfterVerification: true,
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    // A reset is how someone takes back an account they no longer trust, so
    // every existing session -- including one an attacker holds -- ends with it.
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      const { sendMail, getFromAddress } = await import('@/lib/email')
      const from = await getFromAddress()

      await sendMail({
        from,
        to: user.email,
        subject: 'Reset your WRMS Pro password',
        html: wrapEmail(
          `
            <h2>Password Reset</h2>
            <p>Hi${user.name ? ` ${escapeHtml(user.name)}` : ''},</p>
            <p>We received a request to reset your password. Click the button below to set a new password:</p>
            <div style="text-align: center;">
              ${emailButton('Reset Password', url)}
            </div>
            <p style="color: #6b7280; font-size: 14px;">If you didn't request this, you can safely ignore this email.</p>
            <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 16px 0;" />
            <p style="color: #6b7280; font-size: 12px;">
              This link will expire shortly. If it doesn't work, copy and paste this URL into your browser:<br/>
              <a href="${url}" style="color: #6b7280;">${url}</a>
            </p>
          `,
          {
            headerText: 'Password Reset',
            previewText: 'Reset your WRMS Pro password.',
            hideFooter: true,
          }
        ),
      })
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // 1 day
    cookieCache: {
      enabled: false,
    },
  },
  advanced: {
    useSecureCookies: isProduction,
    crossSubDomainCookies: {
      enabled: true,
    },
    ipAddress: {
      // Client IP for per-user rate limiting. The proxy resolves it into
      // CLIENT_IP_HEADER (see src/lib/client-ip.ts for why the raw
      // x-forwarded-for cannot be used behind CloudFront); the other two are
      // kept for an install where the proxy is bypassed and Cloudflare or
      // nginx sits directly in front. Before this, none of the listed headers
      // matched on the real deployment and Better Auth fell back to one
      // shared rate-limit bucket for the entire userbase -- one person
      // mistyping their password a few times locked sign-in for everyone.
      ipAddressHeaders: [CLIENT_IP_HEADER, 'cf-connecting-ip', 'x-real-ip'],
    },
  },
  databaseHooks: {
    session: {
      create: {
        after: async (session) => {
          // Use Next.js after() to run these DB writes in the background,
          // removing the delay from the user's sign-in request.
          after(async () => {
            try {
              await db.user.update({
                where: { id: session.userId },
                data: { lastLogin: new Date() },
              })

              // Audit: log successful login
              const membership = await db.organizationMember.findFirst({
                where: { userId: session.userId },
                select: { organizationId: true },
              })
              await logAudit(
                { userId: session.userId, organizationId: membership?.organizationId ?? '' },
                {
                  action: 'auth.login',
                  message: 'User logged in',
                  ip: ((session as Record<string, unknown>).ipAddress as string) ?? null,
                  userAgent: ((session as Record<string, unknown>).userAgent as string) ?? null,
                }
              )
            } catch (error) {
              log.error('Failed to run background auth tasks', { err: error })
            }
          })
        },
      },
    },
    user: {
      create: {
        before: async (user, ctx) => {
          // Block registration if disabled via system settings (always disabled in demo mode)
          const setting = isDemoMode
            ? null
            : await db.systemSetting.findUnique({
                where: { key: 'registration.disabled' },
              })
          if (isDemoMode || setting?.value === 'true') {
            // Allow registration if there's a pending invitation for this email
            const invitation = await db.teamInvitation.findFirst({
              where: {
                email: user.email,
                status: 'pending',
                expiresAt: { gt: new Date() },
              },
            })
            if (!invitation) {
              return false
            }
          }
          const body = ctx?.body as { callbackURL?: unknown } | undefined
          if (await invitationVouchesFor(user.email, body?.callbackURL)) {
            return { data: { ...user, emailVerified: true } }
          }
          return { data: user }
        },
        after: async (user) => {
          // Self-hosted installs bootstrap their first user as super admin.
          // Cloud deployments do not -- see shouldBootstrapSuperAdmin.
          const count = await db.user.count()
          if (shouldBootstrapSuperAdmin({ userCount: count, cloudMode: isCloudMode() })) {
            await db.user.update({
              where: { id: user.id },
              data: { isSuperAdmin: true, termsAcceptedAt: new Date() },
            })
          } else {
            await db.user.update({
              where: { id: user.id },
              data: { termsAcceptedAt: new Date() },
            })
          }
        },
      },
    },
  },
  plugins: [
    twoFactor({ issuer: 'WRMS Pro' }),
    nextCookies(), // Must be last plugin
  ],
})
