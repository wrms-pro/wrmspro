'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

/**
 * A thin bar along the top of the viewport while a navigation is in flight.
 *
 * The app had no route-transition feedback at all: a click on a sidebar link
 * did nothing visible until the destination's loading skeleton arrived, which
 * on a cold Lambda can be over a second. People clicked twice.
 *
 * Starts on any click that will navigate within the app -- an internal
 * <a href> with no modifier key, not opening a new tab -- and finishes when
 * the URL actually changes. A navigation that never lands (blocked, same URL)
 * times out rather than sticking. Purely visual; nothing else depends on it.
 */
export function NavigationProgress() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [state, setState] = useState<'idle' | 'loading' | 'done'>('idle')
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const anchor = (event.target as Element | null)?.closest('a[href]')
      if (!(anchor instanceof HTMLAnchorElement)) return
      if (anchor.target && anchor.target !== '_self') return
      if (anchor.hasAttribute('download')) return
      const url = new URL(anchor.href, location.href)
      if (url.origin !== location.origin) return
      if (url.pathname === location.pathname && url.search === location.search) return
      setState('loading')
      if (timeout.current) clearTimeout(timeout.current)
      timeout.current = setTimeout(() => setState('idle'), 15_000)
    }
    document.addEventListener('click', onClick, { capture: true })
    return () => {
      document.removeEventListener('click', onClick, { capture: true })
      if (timeout.current) clearTimeout(timeout.current)
    }
  }, [])

  // The URL changed: the navigation landed.
  const key = `${pathname}?${searchParams}`
  const previous = useRef(key)
  useEffect(() => {
    if (previous.current === key) return
    previous.current = key
    if (timeout.current) clearTimeout(timeout.current)
    setState((current) => (current === 'loading' ? 'done' : current))
    timeout.current = setTimeout(() => setState('idle'), 250)
    return () => {
      if (timeout.current) clearTimeout(timeout.current)
    }
  }, [key])

  if (state === 'idle') return null

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 overflow-hidden"
    >
      <div
        className={
          state === 'loading'
            ? 'h-full w-full origin-left bg-brand animate-[nav-progress_1.4s_ease-out_forwards]'
            : 'h-full w-full origin-left bg-brand transition-[opacity,transform] duration-200 ease-out opacity-0'
        }
      />
    </div>
  )
}
