'use client'

import { cn } from '@/lib/utils'

interface FieldRowProps {
  /** Column name, shown beside the control while the table is stacked. */
  label: string
  /** Optional explanation, surfaced on hover of the label. */
  hint?: string
  className?: string
  children: React.ReactNode
}

/**
 * One cell of a line-item editor (parts, labor, quote lines).
 *
 * While the editor's container is narrow the editors stack into cards, where
 * a bare column of number inputs gives no clue which box is the price and
 * which is the markup, so each control keeps its column name beside it. Once
 * the container reaches `@2xl` the wrapper collapses to `display: contents`
 * and the control drops straight into the parent grid, under the shared header
 * row.
 *
 * The switch has to be the same container query the editors use. It was the
 * viewport `lg` breakpoint, so on a laptop -- wide viewport, narrow service
 * page column -- the rows stayed stacked while every label was hidden, leaving
 * a column of unlabelled boxes (tester report, 2nd round, issue 12).
 */
export function FieldRow({ label, hint, className, children }: FieldRowProps) {
  return (
    <div className={cn('flex items-center gap-2 @2xl:contents', className)}>
      <span
        className="w-28 shrink-0 text-xs font-medium text-muted-foreground @2xl:hidden"
        title={hint}
      >
        {label}
      </span>
      {children}
    </div>
  )
}
