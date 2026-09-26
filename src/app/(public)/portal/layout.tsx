import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from 'next-intl/server'
import { ForceLightTheme } from '@/components/force-light-theme'
import { pickMessages } from '@/i18n/client-messages'

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const messages = await getMessages()

  return (
    <NextIntlClientProvider messages={pickMessages(messages, ['common', 'portal'])}>
      <ForceLightTheme>{children}</ForceLightTheme>
    </NextIntlClientProvider>
  )
}
