'use client'

import { useState } from 'react'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Command, Keyboard, Search, Compass, Zap, Sliders } from 'lucide-react'
import { KEYBOARD_SHORTCUTS, type KeyboardShortcut } from '@/features/shortcuts/Lib/shortcutRegistry'

export function ShortcutsClient() {
  const [filter, setFilter] = useState('')

  const filteredShortcuts = KEYBOARD_SHORTCUTS.filter(
    (s) =>
      s.description.toLowerCase().includes(filter.toLowerCase()) ||
      s.label.toLowerCase().includes(filter.toLowerCase()) ||
      s.key.toLowerCase().includes(filter.toLowerCase())
  )

  const categories = [
    { id: 'general', title: 'General & Global', icon: Keyboard },
    { id: 'navigation', title: 'Quick Navigation', icon: Compass },
    { id: 'actions', title: 'Workshop Actions', icon: Zap },
  ] as const

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Keyboard Shortcuts</h2>
        <p className="text-sm text-muted-foreground">
          Accelerate workshop operations and navigation using power-user keyboard shortcuts.
        </p>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Filter shortcuts (e.g. quote, vehicle, /)..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="pl-9"
        />
      </div>

      <div className="grid gap-6">
        {categories.map((cat) => {
          const items = filteredShortcuts.filter((s) => s.category === cat.id)
          if (items.length === 0) return null
          const Icon = cat.icon

          return (
            <Card key={cat.id}>
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <Icon className="h-5 w-5 text-primary" />
                  <CardTitle className="text-base font-semibold">{cat.title}</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="divide-y">
                {items.map((shortcut) => (
                  <div
                    key={shortcut.key}
                    className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0"
                  >
                    <span className="text-sm text-foreground">{shortcut.description}</span>
                    <div className="flex items-center gap-1">
                      {shortcut.label.split(' then ').map((k, i, arr) => (
                        <span key={k} className="flex items-center gap-1">
                          <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded border border-border bg-muted px-1.5 font-mono text-xs font-semibold text-foreground shadow-sm">
                            {k}
                          </kbd>
                          {i < arr.length - 1 && (
                            <span className="text-xs text-muted-foreground font-medium">then</span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
