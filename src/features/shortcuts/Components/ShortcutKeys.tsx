'use client'

import React, { Fragment } from 'react'
import { cn } from '@/lib/utils'
import { type Combo, comboParts, comboSteps } from '../Lib/keys'
import { useShortcuts } from './ShortcutsProvider'

export function KeyCap({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'pointer-events-none inline-flex h-5 min-w-5 items-center justify-center rounded border border-border bg-muted px-1.5 font-mono text-[11px] font-semibold text-foreground shadow-xs',
        className
      )}
    >
      {children}
    </kbd>
  )
}

export function ComboCaps({
  combo,
  className,
  capClassName,
}: {
  combo: Combo
  className?: string
  capClassName?: string
}) {
  const { platform } = useShortcuts()
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap', className)}>
      {comboSteps(combo).map((step, index) => (
        <Fragment key={`${index}:${step}`}>
          {index > 0 && (
            <span className="px-0.5 font-sans text-xs text-muted-foreground">then</span>
          )}
          {comboParts(step, platform).map((part) => (
            <KeyCap key={part} className={capClassName}>
              {part}
            </KeyCap>
          ))}
        </Fragment>
      ))}
    </span>
  )
}
