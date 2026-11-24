import { Mail } from 'lucide-react'
import {
  siAnthropic,
  siGooglecalendar,
  siMailgun,
  siPaypal,
  siQuickbooks,
  siResend,
  siStripe,
  siTelegram,
  siVonage,
  siWhatsapp,
  siZoom,
} from 'simple-icons'
import { cn } from '@/lib/utils'

type BrandIcon = { path: string; hex: string; title: string }

/** Official marks from simple-icons (CC0), for the services it carries. */
const ICONS: Record<string, BrandIcon> = {
  anthropic: siAnthropic,
  'google-calendar': siGooglecalendar,
  mailgun: siMailgun,
  paypal: siPaypal,
  quickbooks: siQuickbooks,
  resend: siResend,
  stripe: siStripe,
  telegram: siTelegram,
  vonage: siVonage,
  whatsapp: siWhatsapp,
  zoom: siZoom,
}

/**
 * Brands simple-icons does not carry (several asked to be removed) get a
 * lettered tile in their colour rather than a copied logo.
 */
const TILES: Record<string, { letters: string; bg: string; fg?: string }> = {
  openai: { letters: 'AI', bg: '#10A37F' },
  'microsoft-365': { letters: 'M', bg: '#0078D4' },
  twilio: { letters: 'T', bg: '#F22F46' },
  telnyx: { letters: 'Tx', bg: '#00C08B' },
  postmark: { letters: 'P', bg: '#FFDE00', fg: '#1F1F1F' },
  sendgrid: { letters: 'SG', bg: '#1A82E2' },
  ses: { letters: 'SES', bg: '#FF9900', fg: '#1F1F1F' },
  vipps: { letters: 'V', bg: '#FF5B24' },
  nhtsa: { letters: 'US', bg: '#0B3D91' },
  rdw: { letters: 'RDW', bg: '#154273' },
  vegvesen: { letters: 'SV', bg: '#444F55' },
  regcheck: { letters: 'RC', bg: '#2E7D32' },
  'openapi-automotive': { letters: 'OA', bg: '#1976D2' },
}

export function IntegrationLogo({
  id,
  name,
  className,
}: {
  id: string
  name: string
  className?: string
}) {
  const base = cn(
    'flex size-12 shrink-0 items-center justify-center rounded-xl ring-1 ring-border/60',
    className
  )
  const icon = ICONS[id]
  if (icon) {
    // Near-black marks sit on a white tile so they read in dark mode too.
    const dark = parseInt(icon.hex, 16) < 0x333333
    return (
      <span
        className={base}
        style={{ backgroundColor: dark ? '#FFFFFF' : `#${icon.hex}` }}
        aria-hidden
      >
        <svg viewBox="0 0 24 24" className="size-6" fill={dark ? `#${icon.hex}` : '#FFFFFF'}>
          <path d={icon.path} />
        </svg>
      </span>
    )
  }
  const tile = TILES[id]
  if (tile) {
    return (
      <span
        className={cn(
          base,
          'font-bold tracking-tight',
          tile.letters.length > 2 ? 'text-xs' : 'text-base'
        )}
        style={{ backgroundColor: tile.bg, color: tile.fg ?? '#FFFFFF' }}
        aria-hidden
      >
        {tile.letters}
      </span>
    )
  }
  if (id === 'smtp') {
    return (
      <span className={cn(base, 'bg-muted text-foreground')} aria-hidden>
        <Mail className="size-6" />
      </span>
    )
  }
  return (
    <span className={cn(base, 'bg-muted text-sm font-bold')} aria-hidden>
      {name.slice(0, 2).toUpperCase()}
    </span>
  )
}
