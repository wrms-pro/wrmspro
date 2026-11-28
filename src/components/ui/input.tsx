import * as React from 'react'

import { cn } from '@/lib/utils'

function Input({ className, type, onWheel, ...props }: React.ComponentProps<'input'>) {
  const handleWheel =
    type === 'number'
      ? (e: React.WheelEvent<HTMLInputElement>) => {
          e.currentTarget.blur()
          onWheel?.(e)
        }
      : onWheel

  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'file:text-foreground placeholder:text-muted-foreground/60 selection:bg-primary selection:text-primary-foreground dark:bg-input/30 border-input h-10 w-full min-w-0 rounded-lg border bg-background px-3 py-1 text-base shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)] transition-[color,box-shadow,border-color] duration-200 outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
        'focus-visible:border-brand focus-visible:ring-4 focus-visible:ring-brand/20',
        'aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive',
        className
      )}
      onWheel={handleWheel}
      {...props}
    />
  )
}

export { Input }
