import type { AUDIENCES, VERIFICATION } from '@/features/docs/lib/source'

type Verification = (typeof VERIFICATION)[number]
type Audience = (typeof AUDIENCES)[number]

const base = 'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium'

const VERIFICATION_STYLE: Record<
  Verification,
  { label: string; className: string; title: string }
> = {
  verified: {
    label: 'Verified',
    className: 'border-wrms-success/40 text-wrms-success',
    title: 'Checked against the current WRMS Pro application.',
  },
  'partially-verified': {
    label: 'Partially verified',
    className: 'border-wrms-warning/50 text-wrms-warning',
    title: 'Parts of this page could not be confirmed. Those parts are marked in the text.',
  },
  unverified: {
    label: 'Unverified',
    className: 'border-wrms-warning/50 text-wrms-warning',
    title:
      'This behaviour could not be confirmed in the current application and is pending product confirmation.',
  },
  'not-implemented': {
    label: 'Not available yet',
    className: 'border-fd-border text-fd-muted-foreground',
    title: 'Advertised or planned, but not present in the current application.',
  },
}

/** Shows how confidently a page, or part of one, was verified against the product. */
export function VerificationBadge({ status }: { status: Verification }) {
  const s = VERIFICATION_STYLE[status]
  return (
    <span className={`${base} ${s.className}`} title={s.title}>
      <span aria-hidden="true">{status === 'verified' ? '✓' : '•'}</span>
      <span>
        <span className="sr-only">Verification status: </span>
        {s.label}
      </span>
    </span>
  )
}

/** Alias used inside MDX. */
export const StatusBadge = VerificationBadge

/** Reader persona the page is written for. Not an application role. */
export function RoleBadge({ role }: { role: Audience | string }) {
  return (
    <span className={`${base} border-fd-border bg-fd-secondary text-fd-secondary-foreground`}>
      {role}
    </span>
  )
}

export function AudienceBadges({ audience }: { audience?: readonly string[] }) {
  if (!audience?.length) return null
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="text-fd-muted-foreground">Audience:</span>
      {audience.map((a) => (
        <RoleBadge key={a} role={a} />
      ))}
    </span>
  )
}

/** A feature that is switched on per plan or per workshop setting. */
export function PlanBadge({ feature }: { feature: string }) {
  return (
    <span
      className={`${base} border-wrms-brand/40 text-wrms-brand-text`}
      title="Available only when your plan or workshop settings include it."
    >
      {feature}
    </span>
  )
}

export const FeatureBadge = PlanBadge
