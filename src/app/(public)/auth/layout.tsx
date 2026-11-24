import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from 'next-intl/server'
import { db } from '@/lib/db'
import { pickMessages } from '@/i18n/client-messages'
import { AuthLogoProvider } from '@/components/auth-logo-provider'
import { BroadcastBanner } from '@/components/broadcast-banner'
import { getBroadcast } from '@/lib/broadcast'
import { isCloudMode } from '@/lib/features'

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  // Independent reads, so they go out together rather than one after the other.
  const [logoSetting, broadcast, messages] = await Promise.all([
    isCloudMode()
      ? Promise.resolve(null)
      : db.appSetting.findFirst({
          where: { key: 'workshop.logo' },
          select: { id: true },
        }),
    // An infrastructure incident is worth saying on the sign-in page too: the
    // person who cannot get in is exactly the one who most needs to know why.
    getBroadcast(),
    getMessages(),
  ])

  return (
    <NextIntlClientProvider messages={pickMessages(messages, ['common', 'auth'])}>
      <AuthLogoProvider hasCustomLogo={!!logoSetting}>
        <BroadcastBanner broadcast={broadcast} />
        {children}
      </AuthLogoProvider>
    </NextIntlClientProvider>
  )
}
