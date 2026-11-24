import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'

import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center justify-center rounded-full border border-transparent px-2 py-0.5 text-xs font-medium w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive transition-[color,box-shadow] overflow-hidden',
  {
    variants: {
      variant: {
        default:
          'bg-brand/15 text-brand-text ring-1 ring-inset ring-brand/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)] [a&]:hover:bg-brand/25',
        secondary:
          'bg-secondary/50 text-secondary-foreground ring-1 ring-inset ring-border/40 [a&]:hover:bg-secondary/80',
        destructive:
          'bg-destructive/15 text-destructive-text ring-1 ring-inset ring-destructive/20 [a&]:hover:bg-destructive/25 focus-visible:ring-destructive/40',
        outline:
          'border border-border/60 text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground shadow-sm',
        ghost: '[a&]:hover:bg-accent [a&]:hover:text-accent-foreground',
        link: 'text-brand-text underline-offset-4 [a&]:hover:underline',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
)

function Badge({
  className,
  variant = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'span'

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
