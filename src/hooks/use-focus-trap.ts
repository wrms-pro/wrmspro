'use client'

import { type RefObject, useEffect } from 'react'

/**
 * Elements a browser will put keyboard focus on.
 *
 * `video`/`audio` with controls are here because the lightboxes this exists
 * for are built around them, and a media player is often the only thing in the
 * overlay worth reaching.
 */
const FOCUSABLE = [
  'a[href]',
  'button',
  'input',
  'select',
  'textarea',
  'video[controls]',
  'audio[controls]',
  '[tabindex]',
].join(',')

/**
 * Keep keyboard focus inside an overlay while it is open, and give it back
 * afterwards.
 *
 * The hand-rolled lightboxes are plain fixed divs rather than Radix dialogs,
 * so they get none of a dialog's focus behaviour. `useCloseOnEscape` gave them
 * a way out; this gives them the other half. Without it, opening a lightbox
 * left focus on the thumbnail behind it, so the first Tab moved into the page
 * *underneath* the overlay -- a sighted keyboard user tabbing through
 * controls they cannot see, and a screen reader reading a page that is
 * visually covered.
 *
 * Focus is restored to whatever had it before, because a lightbox opened from
 * the ninth thumbnail in a grid should not drop the user back at the top of
 * the document.
 *
 * This is a trap, not a substitute for a real dialog: it does not mark the
 * rest of the page inert, so a screen reader's virtual cursor can still browse
 * behind the overlay. `aria-modal` on the container is what asks it not to.
 */
export function useFocusTrap(active: boolean, container: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (!active) return
    const node = container.current
    if (!node) return

    const previouslyFocused = document.activeElement as HTMLElement | null

    const focusable = () =>
      Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => !el.hasAttribute('disabled') && el.getAttribute('tabindex') !== '-1'
      )

    // Move focus in. An overlay with nothing focusable in it still has to take
    // focus, or Tab carries on from wherever it was, which is behind.
    const first = focusable()[0]
    if (first) {
      first.focus()
    } else {
      node.setAttribute('tabindex', '-1')
      node.focus()
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return

      const items = focusable()
      if (items.length === 0) {
        // Nothing to move between, so Tab does nothing rather than leaving.
        event.preventDefault()
        return
      }

      const firstItem = items[0]
      const lastItem = items[items.length - 1]
      const current = document.activeElement

      // `!node.contains(current)` also catches focus that has already escaped,
      // which happens when the overlay opens over a focused element.
      if (event.shiftKey) {
        if (current === firstItem || !node.contains(current)) {
          event.preventDefault()
          lastItem.focus()
        }
      } else if (current === lastItem || !node.contains(current)) {
        event.preventDefault()
        firstItem.focus()
      }
    }

    // Capture phase, so the overlay decides before anything inside it does.
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      previouslyFocused?.focus?.()
    }
  }, [active, container])
}
