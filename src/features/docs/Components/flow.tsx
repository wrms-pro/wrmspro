import type { ReactNode } from 'react';

type FlowStep = { label: string; note?: string; href?: string };

/**
 * A workflow diagram: an ordered list of stages joined by arrows. Built from
 * an ordered list rather than an image, so it is read correctly by screen
 * readers, wraps on narrow screens and needs no image assets.
 */
export function Flow({
  steps,
  title,
  direction = 'row',
}: {
  steps: FlowStep[];
  title: string;
  direction?: 'row' | 'column';
}) {
  return (
    <figure className="not-prose my-6 rounded-lg border border-fd-border bg-fd-card p-4">
      <figcaption className="mb-3 text-xs font-semibold uppercase tracking-wide text-fd-muted-foreground">
        {title}
      </figcaption>
      <ol
        className={`flex gap-2 ${direction === 'row' ? 'flex-wrap items-stretch' : 'flex-col'}`}
        aria-label={`${title}, ${steps.length} stages`}
      >
        {steps.map((step, i) => (
          <li
            key={step.label}
            className={`flex items-center gap-2 ${direction === 'column' ? 'flex-col items-start' : ''}`}
          >
            <FlowBox step={step} index={i + 1} />
            {i < steps.length - 1 ? (
              <span aria-hidden="true" className="text-wrms-brand-text">
                {direction === 'row' ? '→' : '↓'}
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </figure>
  );
}

function FlowBox({ step, index }: { step: FlowStep; index: number }) {
  const inner: ReactNode = (
    <>
      <span className="text-[0.7rem] font-semibold text-wrms-brand-text">{index}</span>
      <span className="text-sm font-medium">{step.label}</span>
      {step.note ? <span className="text-xs text-fd-muted-foreground">{step.note}</span> : null}
    </>
  );
  const cls = 'flex min-w-28 flex-col rounded-md border border-fd-border bg-fd-background px-3 py-2';
  return step.href ? (
    <a href={step.href} className={`${cls} hover:border-wrms-brand`}>
      {inner}
    </a>
  ) : (
    <span className={cls}>{inner}</span>
  );
}
