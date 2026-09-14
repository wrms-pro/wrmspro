import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from 'next-intl/server'
import { ForceLightTheme } from '@/components/force-light-theme'
import { pickMessages } from '@/i18n/client-messages'

export default async function ShareLayout({ children }: { children: React.ReactNode }) {
  const messages = await getMessages()

  return (
    // `inspections` is for the media lightbox on a shared inspection.
    <NextIntlClientProvider messages={pickMessages(messages, ['common', 'share', 'inspections'])}>
      <ForceLightTheme>{children}</ForceLightTheme>
    </NextIntlClientProvider>
  )
}
