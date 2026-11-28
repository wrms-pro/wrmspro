'use client'

import * as React from 'react'
import Link from 'next/link'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Search, Keyboard, ExternalLink } from 'lucide-react'
import { KEYBOARD_SHORTCUTS } from '../Lib/shortcutRegistry'

export function ShortcutsHelpDialog() {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState('')

  // Global key listener for '?' to toggle dialog
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is currently typing in an input, textarea, or contentEditable
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }

      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        setOpen((prev) => !prev)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const filtered = KEYBOARD_SHORTCUTS.filter(
    (s) =>
      s.description.toLowerCase().includes(query.toLowerCase()) ||
      s.label.toLowerCase().includes(query.toLowerCase()) ||
      s.key.toLowerCase().includes(query.toLowerCase())
  )

  const categories = [
    { id: 'general', title: 'General & Global' },
    { id: 'navigation', title: 'Quick Navigation' },
    { id: 'actions', title: 'Workshop Actions' },
  ] as const

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Keyboard className="size-5 text-brand" />
            <DialogTitle>Keyboard Shortcuts</DialogTitle>
          </div>
          <DialogDescription>
            Press keys in sequence to navigate and perform actions without touching your mouse.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <Input
              placeholder="Filter shortcuts (e.g. quote, vehicle, /)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9 text-xs"
            />
          </div>

          <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
            {categories.map((cat) => {
              const items = filtered.filter((s) => s.category === cat.id)
              if (items.length === 0) return null

              return (
                <div key={cat.id} className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {cat.title}
                  </h4>
                  <div className="divide-y rounded-xl border bg-card px-3">
                    {items.map((shortcut) => (
                      <div
                        key={shortcut.key}
                        className="flex items-center justify-between py-2 text-xs"
                      >
                        <span className="text-foreground">{shortcut.description}</span>
                        <div className="flex items-center gap-1">
                          {shortcut.label.split(' then ').map((k, i, arr) => (
                            <span key={k} className="flex items-center gap-1">
                              <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-border bg-muted px-1.5 font-mono text-[11px] font-semibold text-foreground shadow-xs">
                                {k}
                              </kbd>
                              {i < arr.length - 1 && (
                                <span className="text-[10px] text-muted-foreground">then</span>
                              )}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>

          <div className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
            <span>
              Press <kbd className="font-mono font-semibold">?</kbd> anywhere to open
            </span>
            <Button variant="link" size="sm" asChild className="h-auto p-0 text-xs">
              <Link href="/settings/shortcuts" onClick={() => setOpen(false)} className="gap-1">
                Customize Shortcuts <ExternalLink className="size-3" />
              </Link>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
