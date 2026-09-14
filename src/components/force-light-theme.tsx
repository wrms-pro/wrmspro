'use client'

import { useForceLightTheme } from '@/hooks/use-force-light-theme'

/**
 * Pins the document to the light theme while mounted.
 *
 * The share and portal layouts used to be client components purely to call
 * this hook. They are server components now, so they can hand their client
 * components a scoped set of messages; the hook lives here instead.
 */
export function ForceLightTheme({ children }: { children: React.ReactNode }) {
  useForceLightTheme()
  return <>{children}</>
}
