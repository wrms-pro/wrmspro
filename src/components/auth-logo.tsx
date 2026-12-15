'use client'

import Image from 'next/image'
import { useHasCustomLogo } from './auth-logo-provider'

/**
 * The WRMS Pro wordmark.
 *
 * Two assets rather than one filtered asset. The logo's ink is #121B22, which
 * is exactly the dark theme's card colour -- on a dark surface the wordmark
 * would disappear into the panel behind it. The previous fix was a filter
 * chain (invert, grayscale, brightness, contrast, blend) that made the mark
 * legible by draining the red out of it, so the brand colour survived only in
 * light mode.
 *
 * The dark variant recolours the ink to the foreground tint and keeps the red
 * at the dark-theme brand value, which clears 4.5:1 on the card. Both files
 * carry real alpha, so neither needs a blend mode to hide a white box.
 */
const LOCKUP_W = 1447
const LOCKUP_H = 231

export function AuthLogo({ alt, priority = false }: { alt: string; priority?: boolean }) {
  const hasCustomLogo = useHasCustomLogo()

  if (hasCustomLogo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src="/api/public/logo" alt={alt} className="h-11 w-auto" />
    )
  }

  return (
    <>
      <Image
        src="/wrms_pro_logo.png"
        alt={alt}
        width={LOCKUP_W}
        height={LOCKUP_H}
        sizes="276px"
        className="h-11 w-auto dark:hidden"
        priority={priority}
      />
      <Image
        src="/wrms_pro_logo_dark.png"
        alt=""
        aria-hidden="true"
        width={LOCKUP_W}
        height={LOCKUP_H}
        sizes="276px"
        className="hidden h-11 w-auto dark:block"
      />
    </>
  )
}
