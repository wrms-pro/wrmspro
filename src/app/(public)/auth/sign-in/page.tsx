import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { db } from '@/lib/db'
import { auth } from '@/lib/auth'
import { SignInForm } from './sign-in-form'
import { isDemoMode } from '@/lib/demo'

export const dynamic = 'force-dynamic'

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string }>
}) {
  // Someone who still holds a session does not need this page. Without the
  // check, pressing Back after signing in lands here and shows the login
  // form, which reads as "you have been logged out" even though the session
  // cookie is untouched and still valid. `/auth/sign-up` already guarded
  // this; sign-in did not.
  const session = await auth.api.getSession({ headers: await headers() })
  if (session?.user?.id) {
    const params = await searchParams
    // Only ever bounce to an in-app path, so a crafted ?redirect= cannot use
    // this as an open redirect to another origin.
    const target = params.redirect
    redirect(target && target.startsWith('/') && !target.startsWith('//') ? target : '/dashboard')
  }

  const regSetting = isDemoMode
    ? null
    : await db.systemSetting.findUnique({
        where: { key: 'registration.disabled' },
        select: { value: true },
      })

  return (
    <SignInForm
      registrationDisabled={isDemoMode || regSetting?.value === 'true'}
      demoMode={isDemoMode}
    />
  )
}
