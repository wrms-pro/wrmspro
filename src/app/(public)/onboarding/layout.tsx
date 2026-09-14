import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from 'next-intl/server'
import { pickMessages } from '@/i18n/client-messages'

export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const messages = await getMessages()

  return (
    <NextIntlClientProvider messages={pickMessages(messages, ['common', 'onboarding'])}>
      {children}
    </NextIntlClientProvider>
  )
}
