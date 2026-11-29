import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { db } from '@/lib/db'
import { auth } from '@/lib/auth'
import { SignUpForm } from './sign-up-form'
import { isDemoMode } from '@/lib/demo'
import { safeInternalPath } from '@/lib/safe-redirect'

export const dynamic = 'force-dynamic'

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string; redirect?: string }>
}) {
  const params = await searchParams
  const inviteToken = params.invite
  // In-app paths only: this used to pass the raw parameter to redirect(), so
  // a signed-in user following /auth/sign-up?redirect=https://... left the
  // site. Sign-in already guarded this; sign-up did not.
  const redirectTo = params.redirect ? safeInternalPath(params.redirect) : undefined

  // Already signed in. Someone holding an invitation still needs to accept
  // it -- an existing account invited to a second workshop, say -- and that
  // happens on the onboarding page, which reads the token. Without this they
  // were bounced to the dashboard and the invitation stayed pending.
  // Note: demo visitors exploring the app (demo@wrms-pro.com) must be allowed
  // to reach the sign-up page so they can create their real workshop account.
  const session = await auth.api.getSession({ headers: new Headers(await headers()) })
  if (session?.user?.id && session.user.email !== 'demo@wrms-pro.com') {
    redirect(
      inviteToken
        ? `/onboarding?invite=${encodeURIComponent(inviteToken)}`
        : (redirectTo ?? '/dashboard')
    )
  }

  // If there's an invite token, skip the registration-disabled check
  if (!inviteToken) {
    if (isDemoMode) {
      redirect('/auth/sign-in')
    }
    const regSetting = await db.systemSetting.findUnique({
      where: { key: 'registration.disabled' },
      select: { value: true },
    })

    if (regSetting?.value === 'true') {
      redirect('/auth/sign-in')
    }
  }

  const emailVerificationRequired = true

  return (
    <SignUpForm
      inviteToken={inviteToken}
      emailVerificationRequired={emailVerificationRequired}
      redirectTo={redirectTo}
    />
  )
}
