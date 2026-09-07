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

/**
 * The same five overlays, now announced as dialogs.
 *
 * Closing on Escape and trapping focus made them usable with a keyboard. It
 * did not make them *findable*: without `role="dialog"` a screen reader's
 * virtual cursor still browses the page behind the overlay, so the user is
 * reading a page they cannot interact with and has no way to tell.
 *
 * `aria-modal` is the half that hides the background, and the name is not
 * optional — `role="dialog"` without an accessible name is its own WCAG
 * failure, which is why these carried neither until strings existed in all
 * twelve locales.
 */
describe('the hand-rolled lightboxes announce themselves', () => {
  const OVERLAYS = [
    ['app/(authenticated)/inventory/inventory-client.tsx', 'image gallery'],
    ['app/(authenticated)/vehicles/[id]/vehicle-detail-client.tsx', 'vehicle image'],
    ['features/vehicles/Components/service-detail/ServiceAttachments.tsx', 'video player'],
    ['features/vehicles/Components/service-detail/ImageCarousel.tsx', 'attachment carousel'],
    ['app/(public)/share/invoice/[orgId]/[token]/invoice-view.tsx', 'shared invoice image'],
  ] as const

  const read = (file: string) => {
    const { readFileSync } = require('node:fs') as typeof import('node:fs')
    const { join } = require('node:path') as typeof import('node:path')
    return readFileSync(join(process.cwd(), 'src', file), 'utf8')
  }

  it.each(OVERLAYS)('%s (%s) is a modal dialog', (file) => {
    const source = read(file)
    expect(source, `${file} has no role="dialog"`).toContain('role="dialog"')
    expect(source, `${file} does not hide the page behind it`).toContain('aria-modal="true"')
  })

  it.each(OVERLAYS)('%s (%s) is named', (file) => {
    // A translated name, not a literal. An English string here would reach
    // eleven other locales untranslated, which is the reason the role was
    // left off rather than added without one.
    expect(
      /aria-label=\{tOverlay\(/.test(read(file)),
      `${file} is a dialog with no accessible name, which is its own violation`
    ).toBe(true)
  })
})

/**
 * The datetime picker's number fields.
 *
 * `components/ui` primitives leave their strings to the caller, so the fix is
 * a `timeLabels` prop rather than translations inside the component. That only
 * closes the gap if callers actually pass it — which is exactly the state the
 * component was already in, since it has always spread `{...props}` and no
 * caller ever supplied an `aria-label`.
 */
describe('the datetime picker is named by its callers', () => {
  const CALLERS = [
    'features/vehicles/Components/service-edit/ScheduleTimesSection.tsx',
    'features/workboard/Components/JobDetailPopover.tsx',
  ] as const

  it.each(CALLERS)('%s names the hour and minute fields', (file) => {
    const { readFileSync } = require('node:fs') as typeof import('node:fs')
    const { join } = require('node:path') as typeof import('node:path')
    const source = readFileSync(join(process.cwd(), 'src', file), 'utf8')

    const pickers = source.split('<DateTimePicker').length - 1
    const labelled = source.split('timeLabels=').length - 1
    expect(pickers, `${file} renders no DateTimePicker; update this list`).toBeGreaterThan(0)
    expect(
      labelled,
      `${file} has ${pickers} DateTimePicker(s) and ${labelled} labelled`
    ).toBe(pickers)
  })
})
