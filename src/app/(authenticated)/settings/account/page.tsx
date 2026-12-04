import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { redirect } from 'next/navigation'
import { AccountSettings } from './account-settings'
import { parseUserAgent, type UserSessionInfo } from '@/features/settings/Lib/userAgent'
import { getMemberSignature } from '@/features/signatures/Actions/signatureActions'
import { listMyPasskeys } from '@/features/settings/Actions/passkeyActions'

export default async function AccountSettingsPage() {
  const session = await auth.api.getSession({ headers: new Headers(await headers()) })
  if (!session) redirect('/auth/sign-in')

  const [user, _verificationSetting, credential, sessions, signatureResult, passkeysResult] =
    await Promise.all([
      db.user.findUnique({
        where: { id: session.user.id },
        select: { twoFactorEnabled: true, emailVerified: true },
      }),
      db.systemSetting.findUnique({
        where: { key: 'email.verificationRequired' },
        select: { value: true },
      }),
      // Someone who signed up with Google has no password. The change-password
      // form and the two-factor setup (which asks for the password) both used
      // to render for them regardless and fail with "invalid password".
      db.account.findFirst({
        where: { userId: session.user.id, providerId: 'credential' },
        select: { id: true },
      }),
      db.session.findMany({
        where: {
          userId: session.user.id,
          expiresAt: { gt: new Date() },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      getMemberSignature(),
      listMyPasskeys(),
    ])

  const currentToken = session.session?.token
  const initialSessions: UserSessionInfo[] = sessions.map((s) => {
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

  return (
    <AccountSettings
      twoFactorEnabled={user?.twoFactorEnabled ?? false}
      emailVerified={user?.emailVerified ?? false}
      emailVerificationRequired={true}
      hasPassword={!!credential}
      initialSessions={initialSessions}
      initialSignature={
        signatureResult.success ? (signatureResult.data?.signatureData ?? null) : null
      }
      initialPasskeys={passkeysResult.success ? (passkeysResult.data ?? []) : []}
    />
  )
}
