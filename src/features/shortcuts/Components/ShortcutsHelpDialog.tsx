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
import { SHORTCUTS, SHORTCUT_GROUPS } from '../Lib/registry'
import { useShortcuts } from './ShortcutsProvider'
import { activeKeys } from '../Lib/preferences'
import { ComboCaps } from './ShortcutKeys'

interface ShortcutsHelpDialogProps {
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export function ShortcutsHelpDialog({
  open: controlledOpen,
  onOpenChange,
}: ShortcutsHelpDialogProps) {
  const [internalOpen, setInternalOpen] = React.useState(false)
  const [query, setQuery] = React.useState('')
  const { prefs } = useShortcuts()

  const isControlled = controlledOpen !== undefined
  const open = isControlled ? controlledOpen : internalOpen
  const setOpen = (val: boolean) => {
    if (isControlled) {
      onOpenChange?.(val)
    } else {
      setInternalOpen(val)
    }
  }

  // Global fallback listener for '?' if not already captured
  React.useEffect(() => {
    if (isControlled) return
    const handleKeyDown = (e: KeyboardEvent) => {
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
        setOpen(!open)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isControlled, open])

  const filtered = SHORTCUTS.filter(
    (s) =>
      s.label.toLowerCase().includes(query.toLowerCase()) ||
      activeKeys(s, prefs).some((k) => k.toLowerCase().includes(query.toLowerCase()))
  )

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Keyboard className="size-5 text-brand" />
            <DialogTitle>Keyboard Shortcuts</DialogTitle>
          </div>
          <DialogDescription>
            Navigate and perform common actions in WRMS Pro without using your mouse.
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
            {SHORTCUT_GROUPS.map((group) => {
              const items = filtered.filter((s) => s.group === group.id)
              if (items.length === 0) return null

              return (
                <div key={group.id} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {group.title}
                    </h4>
                    <span className="text-[10px] text-muted-foreground">{group.scope}</span>
                  </div>
                  <div className="divide-y rounded-xl border bg-card px-3">
                    {items.map((shortcut) => {
                      const keys = activeKeys(shortcut, prefs)
                      if (keys.length === 0) return null
                      return (
                        <div
                          key={shortcut.id}
                          className="flex items-center justify-between py-2 text-xs"
                        >
                          <span className="text-foreground">{shortcut.label}</span>
                          <div className="flex items-center gap-1.5">
                            {keys.map((combo) => (
                              <ComboCaps key={combo} combo={combo} />
                            ))}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>

          <div className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
            <span>
              Press <kbd className="rounded border px-1 font-mono font-semibold">?</kbd> anywhere to
              open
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
