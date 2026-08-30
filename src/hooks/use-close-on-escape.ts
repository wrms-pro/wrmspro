'use client'

import { useEffect } from 'react'

/**
 * Close an overlay when Escape is pressed.
 *
 * The hand-rolled lightboxes -- an image, a gallery, a video player -- are
 * plain fixed divs rather than Radix dialogs, so they get none of a dialog's
 * keyboard behaviour for free. Three of the five had no Escape handler, and
 * the vehicle image lightbox had no close control of any kind: it dismissed
 * only on a click of its backdrop, so someone working without a mouse could
 * open it and not get out.
 *
 * `active` so the listener is only bound while the overlay is up. Without it
 * every mounted overlay would answer an Escape meant for something else.
 */
export function useCloseOnEscape(active: boolean, onClose: () => void): void {
  useEffect(() => {
    if (!active) return
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [active, onClose])
}
