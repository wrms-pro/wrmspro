/* Ported & adapted for WRMS Pro from TorqVoice (Elastic License 2.0) */

import { Money } from '@/lib/money'
import { type DecimalLike, moneyFromColumn } from '@/lib/money-prisma'
import { addZonedDays, startOfZonedDay } from '@/lib/timezone'

export type ShareKind = 'invoice' | 'quote' | 'inspection'
export type ShareExpiryMode = 'never' | 'afterSharing' | 'afterPayment'

export interface ShareExpiryRule {
  mode: ShareExpiryMode
  days: number
}

export type ShareExpiryRules = Record<ShareKind, ShareExpiryRule>

export const SHARE_KINDS: ShareKind[] = ['invoice', 'quote', 'inspection']

export const SHARE_EXPIRY_MODES: Record<ShareKind, ShareExpiryMode[]> = {
  invoice: ['never', 'afterPayment', 'afterSharing'],
  quote: ['never', 'afterSharing'],
  inspection: ['never', 'afterSharing'],
}

export const SHARE_EXPIRY_DEFAULT_DAYS = 30

export const SHARE_EXPIRY_DEFAULT_MODES: Record<ShareKind, ShareExpiryMode> = {
  invoice: 'afterPayment',
  quote: 'afterSharing',
  inspection: 'afterSharing',
}

export const SHARE_EXPIRY_MAX_DAYS = 3650

export const SHARE_EXPIRY_SETTING_KEYS: Record<ShareKind, { mode: string; days: string }> = {
  invoice: { mode: 'shareLinks.invoiceExpiry', days: 'shareLinks.invoiceExpiryDays' },
  quote: { mode: 'shareLinks.quoteExpiry', days: 'shareLinks.quoteExpiryDays' },
  inspection: { mode: 'shareLinks.inspectionExpiry', days: 'shareLinks.inspectionExpiryDays' },
}

export const ALL_SHARE_EXPIRY_SETTING_KEYS: string[] = SHARE_KINDS.flatMap((kind) => [
  SHARE_EXPIRY_SETTING_KEYS[kind].mode,
  SHARE_EXPIRY_SETTING_KEYS[kind].days,
])

export function shareExpiryDays(value: string | number | null | undefined): number {
  const n = typeof value === 'number' ? value : Number.parseInt(value ?? '', 10)
  if (!Number.isFinite(n) || n < 1) return SHARE_EXPIRY_DEFAULT_DAYS
  return Math.min(Math.floor(n), SHARE_EXPIRY_MAX_DAYS)
}

export function readShareExpiryRules(
  settings: Record<string, string | undefined>
): ShareExpiryRules {
  const rule = (kind: ShareKind): ShareExpiryRule => {
    const keys = SHARE_EXPIRY_SETTING_KEYS[kind]
    const saved = settings[keys.mode] as ShareExpiryMode | undefined
    const mode =
      saved && SHARE_EXPIRY_MODES[kind].includes(saved) ? saved : SHARE_EXPIRY_DEFAULT_MODES[kind]
    return { mode, days: shareExpiryDays(settings[keys.days]) }
  }
  return { invoice: rule('invoice'), quote: rule('quote'), inspection: rule('inspection') }
}

/**
 * Reset marker applied when revoking or minting a fresh share link so previous
 * per-document overrides never leak onto a replacement link.
 */
export const FRESH_SHARE_LINK = {
  shareExpiresAt: null,
  shareNeverExpires: false,
  shareRenewedAt: null,
} as const

export interface ShareLinkFacts {
  sharedAt: Date | null
  renewedAt: Date | null
  expiresAt: Date | null
  neverExpires: boolean
  payment?: { paid: boolean; at: Date | null }
}

export type ShareExpiry =
  | { kind: 'never'; source: 'document' | 'workshop' }
  | { kind: 'untilPaid'; source: 'workshop' }
  | { kind: 'date'; at: Date; source: 'document' | 'workshop' }

function latest(...dates: (Date | null | undefined)[]): Date | null {
  let best: Date | null = null
  for (const d of dates) if (d && (!best || d > best)) best = d
  return best
}

function endOfDayAfter(from: Date, days: number, timeZone: string): Date {
  return new Date(addZonedDays(from, days + 1, timeZone).getTime() - 1)
}

export function shareExpiry(
  facts: ShareLinkFacts,
  rule: ShareExpiryRule,
  timeZone: string
): ShareExpiry {
  if (facts.neverExpires) return { kind: 'never', source: 'document' }
  if (facts.expiresAt) return { kind: 'date', at: facts.expiresAt, source: 'document' }

  if (rule.mode === 'never') return { kind: 'never', source: 'workshop' }

  if (rule.mode === 'afterPayment' && facts.payment) {
    if (!facts.payment.paid) return { kind: 'untilPaid', source: 'workshop' }
    const from = latest(facts.payment.at, facts.sharedAt, facts.renewedAt)
    if (!from) return { kind: 'never', source: 'workshop' }
    return { kind: 'date', at: endOfDayAfter(from, rule.days, timeZone), source: 'workshop' }
  }

  const from = latest(facts.sharedAt, facts.renewedAt)
  if (!from) return { kind: 'never', source: 'workshop' }
  return { kind: 'date', at: endOfDayAfter(from, rule.days, timeZone), source: 'workshop' }
}

export function isShareExpired(expiry: ShareExpiry, now: Date = new Date()): boolean {
  return expiry.kind === 'date' && expiry.at.getTime() < now.getTime()
}

export function shareOpenUntilDay(
  expiry: ShareExpiry,
  timeZone: string,
  now: Date = new Date()
): Date | null {
  if (expiry.kind !== 'date' || isShareExpired(expiry, now)) return null
  const dayStart = startOfZonedDay(expiry.at, timeZone)
  const endsTheDay = addZonedDays(expiry.at, 1, timeZone).getTime() - expiry.at.getTime() <= 60_000
  if (endsTheDay || dayStart.getTime() <= now.getTime()) return expiry.at
  return new Date(dayStart.getTime() - 1)
}

const HALF_CENT = Money.fromString('0.005')

export function invoicePayment(invoice: {
  totalAmount: DecimalLike | number | string
  manuallyPaid: boolean
  manuallyPaidAt: Date | null
  payments: { amount: DecimalLike | number | string; date: Date }[]
}): { paid: boolean; at: Date | null } {
  const lastPayment = latest(...invoice.payments.map((p) => p.date))
  if (invoice.manuallyPaid) return { paid: true, at: invoice.manuallyPaidAt ?? lastPayment }
  const total = moneyFromColumn(invoice.totalAmount)
  const recorded = invoice.payments.reduce(
    (sum, p) => sum.add(moneyFromColumn(p.amount)),
    Money.zero()
  )
  const balance = total.subtract(recorded)
  return balance.lessThanOrEqual(HALF_CENT)
    ? { paid: true, at: lastPayment }
    : { paid: false, at: null }
}
