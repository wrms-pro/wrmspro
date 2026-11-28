import type { ComponentType, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * The house card. One look for every panel in the app: an icon chip in the
 * theme colour, a title block, an optional action on the right, and a hairline
 * under the header that starts in primary and fades out. Compose the inside
 * freely — lists pass `contentClassName="p-0"` and draw their own rows.
 *
 * The design conceit is that the chip is the card's light source: the sheen
 * is a radial glow centred on it, the chip face carries a top-lit gradient,
 * and the hairline is brightest directly beneath it. Hovering the card feeds
 * the light — glow, hairline and border all lift a step, smoothly. None of it
 * is load-bearing; every effect degrades to a plain bordered card.
 *
 * The content region carries data-slot="app-card-content": the dashboard
 * grid's CSS targets it as the scroll area, so the footer stays pinned below
 * a scrolling list instead of becoming the scroll area itself.
 */
export function AppCard({
  id,
  icon: Icon,
  title,
  badge,
  description,
  action,
  subheader,
  footer,
  children,
  className,
  contentClassName,
}: {
  id?: string
  icon?: ComponentType<{ className?: string }>
  title: ReactNode
  /** Small count pill after the title. Pass `list.length || undefined` to hide zeros. */
  badge?: ReactNode
  /** One quiet line under the title. */
  description?: ReactNode
  /** Right-aligned header slot: an icon button, a "view all" link. */
  action?: ReactNode
  /** Full-width row between the title block and the hairline (tabs, filters). */
  subheader?: ReactNode
  /** Pinned strip under the content: a "view all" link, a total, a caption. */
  footer?: ReactNode
  children: ReactNode
  className?: string
  /** Overrides the content padding; lists that draw their own rows pass "p-0". */
  contentClassName?: string
}) {
  return (
    <div
      id={id}
      data-slot="card"
      className={cn(
        'group/card relative flex flex-col overflow-hidden rounded-2xl border border-border/40 bg-card/70 backdrop-blur-3xl text-card-foreground',
        // Two shadows instead of one: a crisp 1px seat and a soft, low drop.
        'shadow-[0_4px_24px_-8px_rgb(0_0_0/0.25)]',
        // Hover: the whole card wakes one step — deeper drop, edge leaning
        // primary.
        'transition-all duration-500 ease-out hover:border-brand/40 hover:-translate-y-1 hover:shadow-[0_12px_40px_-12px_rgba(var(--brand-rgb),0.15)]',
        // The sheen: a radial glow centred on the icon chip rather than a flat
        // band, so the header reads as lit by the chip. A second, brighter
        // pass fades in on hover — gradients can't transition, opacity can.
        // inset-0, not a fixed-height strip: the ellipse must finish its own
        // fade-out inside the layer, or its clip edge draws a hard line.
        'before:pointer-events-none before:absolute before:inset-0 before:bg-[radial-gradient(8rem_5rem_at_2.75rem_2.5rem,color-mix(in_oklab,var(--primary)_6%,transparent),transparent_70%)]',
        'after:pointer-events-none after:absolute after:inset-0 after:opacity-0 after:transition-opacity after:duration-300 after:bg-[radial-gradient(9.5rem_6rem_at_2.75rem_2.5rem,color-mix(in_oklab,var(--primary)_6%,transparent),transparent_70%)] hover:after:opacity-100',
        className
      )}
    >
      <div className="relative shrink-0">
        <div className="flex items-start gap-3 px-5 pb-3 pt-4">
          {Icon && (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand/20 to-brand/5 text-brand-text ring-1 ring-inset ring-brand/30 shadow-[inset_0_2px_4px_rgba(255_255_255/0.1),0_4px_12px_rgba(var(--brand-rgb),0.1)] transition-transform duration-300 group-hover/card:scale-110">
              <Icon className="h-5 w-5 drop-shadow-sm" />
            </div>
          )}
          <div className="min-w-0 flex-1 self-center">
            <h2 className="flex items-center gap-2 text-base font-bold tracking-tight">
              <span className="truncate">{title}</span>
              {badge != null && (
                <span className="shrink-0 rounded-full bg-brand/15 px-2 py-0.5 text-xs font-bold tabular-nums text-brand-text ring-1 ring-inset ring-brand/25 shadow-sm">
                  {badge}
                </span>
              )}
            </h2>
            {description && (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{description}</p>
            )}
          </div>
          {action && <div className="shrink-0 self-center">{action}</div>}
        </div>
        {subheader && <div className="px-5 pb-3">{subheader}</div>}
        {/* Signature hairline: primary under the chip, gone by the far edge.
            The brighter copy fades in with the hover glow. */}
        <div className="relative h-px">
          <div className="absolute inset-0 bg-linear-to-r from-brand/40 via-card-edge to-transparent" />
          <div className="absolute inset-0 bg-linear-to-r from-brand/70 via-brand/15 to-transparent opacity-0 transition-opacity duration-300 group-hover/card:opacity-100" />
        </div>
      </div>
      <div
        data-slot="app-card-content"
        className={cn('min-h-0 flex-1 p-5 pt-4 text-sm', contentClassName)}
      >
        {children}
      </div>
      {footer && (
        <div
          data-slot="app-card-footer"
          className="shrink-0 border-t border-border/30 bg-muted/20 px-5 py-3 text-xs font-medium text-muted-foreground/80 backdrop-blur-md transition-colors group-hover/card:bg-muted/30"
        >
          {footer}
        </div>
      )}
    </div>
  )
}
