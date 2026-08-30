/**
 * An overlay keeps the keyboard, and hands it back.
 *
 * The hand-rolled lightboxes are fixed divs, not dialogs. `useCloseOnEscape`
 * gave them a way out; without a trap the first Tab after opening one moved
 * into the page *underneath* it -- controls the user cannot see, on a page
 * that is visually covered.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { useRef, useState } from 'react'
import { describe, expect, it } from 'vitest'
import { useFocusTrap } from '@/hooks/use-focus-trap'

function Page({ empty = false }: { empty?: boolean }) {
  const [open, setOpen] = useState(false)
  const overlay = useRef<HTMLDivElement>(null)
  useFocusTrap(open, overlay)

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        open
      </button>
      <button type="button">behind</button>
      {open && (
        <div ref={overlay} role="dialog" aria-modal="true">
          {!empty && (
            <>
              <button type="button" onClick={() => setOpen(false)}>
                close
              </button>
              <button type="button">download</button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

const tab = (shiftKey = false) => fireEvent.keyDown(document, { key: 'Tab', shiftKey })

describe('useFocusTrap', () => {
  it('moves focus into the overlay when it opens', () => {
    render(<Page />)
    screen.getByText('open').focus()

    fireEvent.click(screen.getByText('open'))

    expect(document.activeElement).toBe(screen.getByText('close'))
  })

  it('wraps from the last control back to the first', () => {
    render(<Page />)
    fireEvent.click(screen.getByText('open'))
    screen.getByText('download').focus()

    tab()

    expect(document.activeElement).toBe(screen.getByText('close'))
  })

  it('wraps backwards from the first control to the last', () => {
    render(<Page />)
    fireEvent.click(screen.getByText('open'))
    screen.getByText('close').focus()

    tab(true)

    expect(document.activeElement).toBe(screen.getByText('download'))
  })

  it('pulls focus back if it is somehow outside', () => {
    render(<Page />)
    fireEvent.click(screen.getByText('open'))
    // The case this exists for: focus sitting on the page behind the overlay.
    screen.getByText('behind').focus()

    tab()

    expect(document.activeElement).toBe(screen.getByText('close'))
  })

  it('returns focus to whatever had it before', () => {
    render(<Page />)
    const opener = screen.getByText('open')
    opener.focus()
    fireEvent.click(opener)
    expect(document.activeElement).toBe(screen.getByText('close'))

    fireEvent.click(screen.getByText('close'))

    // A lightbox opened from the ninth thumbnail in a grid must not drop the
    // user back at the top of the document.
    expect(document.activeElement, 'focus was not given back').toBe(opener)
  })

  it('takes focus even when the overlay holds nothing focusable', () => {
    render(<Page empty />)
    screen.getByText('open').focus()

    fireEvent.click(screen.getByText('open'))

    // Otherwise Tab would carry on from the opener, which is behind the overlay.
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
  })

  it('does not hold the keyboard while closed', () => {
    render(<Page />)
    screen.getByText('open').focus()

    tab()

    expect(document.activeElement, 'an unopened overlay must not trap Tab').toBe(
      screen.getByText('open')
    )
  })

  /**
   * The test above passes for the wrong reason: an unopened overlay is not
   * rendered, so the ref is null and the hook stops at `!node` whether it
   * checks `active` or not. Removing the `active` guard entirely does not
   * break it. This keeps the container mounted so only the flag differs, which
   * is the shape a caller reaches for when animating an overlay out.
   */
  it('does nothing while inactive, even with the container mounted', () => {
    function AlwaysMounted({ active }: { active: boolean }) {
      const overlay = useRef<HTMLDivElement>(null)
      useFocusTrap(active, overlay)
      return (
        <div>
          <button type="button">outside</button>
          <div ref={overlay}>
            <button type="button">inside</button>
          </div>
        </div>
      )
    }

    render(<AlwaysMounted active={false} />)
    const outside = screen.getByText('outside')
    outside.focus()

    tab()

    expect(document.activeElement, 'an inactive trap must not pull focus').toBe(outside)
  })
})
