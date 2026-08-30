/**
 * An overlay you can open with a mouse, you can leave with a keyboard.
 *
 * The lightboxes here are hand-rolled fixed divs rather than Radix dialogs, so
 * they inherit none of a dialog's keyboard behaviour. Three of five had no
 * Escape handler, and the vehicle image lightbox had no close control at all --
 * it dismissed only on a click of its own backdrop, so someone working without
 * a mouse could open it and not get out.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useCloseOnEscape } from '@/hooks/use-close-on-escape'

function Overlay({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(true)
  useCloseOnEscape(open, () => {
    setOpen(false)
    onClose?.()
  })
  return open ? <div>the overlay</div> : <div>closed</div>
}

const pressEscape = () => fireEvent.keyDown(window, { key: 'Escape' })

describe('useCloseOnEscape', () => {
  it('closes on Escape', () => {
    render(<Overlay />)
    expect(screen.getByText('the overlay')).toBeInTheDocument()

    pressEscape()

    expect(screen.getByText('closed')).toBeInTheDocument()
  })

  it('ignores other keys', () => {
    render(<Overlay />)

    fireEvent.keyDown(window, { key: 'Enter' })
    fireEvent.keyDown(window, { key: 'a' })

    expect(screen.getByText('the overlay')).toBeInTheDocument()
  })

  it('stops listening once closed, so it cannot answer twice', () => {
    const onClose = vi.fn()
    render(<Overlay onClose={onClose} />)

    pressEscape()
    pressEscape()

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does not listen while inactive', () => {
    const onClose = vi.fn()
    function Inactive() {
      useCloseOnEscape(false, onClose)
      return <div>not showing</div>
    }
    render(<Inactive />)

    pressEscape()

    expect(
      onClose,
      'a closed overlay must not answer an Escape meant for something else'
    ).not.toHaveBeenCalled()
  })
})

describe('the hand-rolled lightboxes', () => {
  /**
   * Source-level, because each lives inside a large page component that would
   * need most of an application mocked to render. The property is that the
   * overlay is wired to something that handles Escape at all.
   */
  const OVERLAYS = [
    ['app/(authenticated)/inventory/inventory-client.tsx', 'image gallery'],
    ['app/(authenticated)/vehicles/[id]/vehicle-detail-client.tsx', 'vehicle image'],
    ['features/vehicles/Components/service-detail/ServiceAttachments.tsx', 'video player'],
    ['features/vehicles/Components/service-detail/ImageCarousel.tsx', 'attachment carousel'],
    ['app/(public)/share/invoice/[orgId]/[token]/invoice-view.tsx', 'shared invoice image'],
  ] as const

  const sourceOf = (file: string) => {
    const { readFileSync } = require('node:fs') as typeof import('node:fs')
    const { join } = require('node:path') as typeof import('node:path')
    return readFileSync(join(process.cwd(), 'src', file), 'utf8')
  }

  it.each(OVERLAYS)('%s (%s) can be dismissed from the keyboard', (file) => {
    // The call, not the name: `import { useCloseOnEscape }` left behind by a
    // deleted call satisfied the first version of this, so removing the
    // handler passed.
    expect(
      /useCloseOnEscape\(|['"]Escape['"]/.test(sourceOf(file)),
      `${file} renders a fixed overlay with no way out of it from the keyboard`
    ).toBe(true)
  })

  it.each(OVERLAYS)('%s (%s) keeps focus inside itself', (file) => {
    const source = sourceOf(file)

    // Both halves. Calling the hook without attaching the ref reads as done
    // and does nothing -- the container is null, so it returns immediately.
    // That is exactly what happened to the shared invoice carousel when these
    // were wired up, and only a typecheck error on an unrelated line caught it.
    expect(
      /useFocusTrap\(/.test(source),
      `${file} does not trap focus, so Tab leaves for the page underneath`
    ).toBe(true)
    expect(
      /ref=\{lightbox\}/.test(source),
      `${file} calls useFocusTrap but never attaches the ref, so it does nothing`
    ).toBe(true)
  })
})
