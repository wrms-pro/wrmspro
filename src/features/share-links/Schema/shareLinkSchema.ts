/* Ported & adapted for WRMS Pro from TorqVoice (Elastic License 2.0) */
import { z } from 'zod'

export const shareKindSchema = z.enum(['invoice', 'quote', 'inspection'])

export const shareLinkRefSchema = z.object({
  kind: shareKindSchema,
  id: z.string().min(1),
})

export const MAX_REVOKE_LINKS = 200

export const setShareLinkExpirySchema = shareLinkRefSchema.extend({
  choice: z.enum(['workshop', 'never', 'date']),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
})

export const shareExpiryViewSchema = z.object({
  kind: z.enum(['never', 'untilPaid', 'date']),
  source: z.enum(['document', 'workshop']),
  at: z.string().nullable(),
  expired: z.boolean(),
  rule: z.object({
    mode: z.enum(['never', 'afterSharing', 'afterPayment']),
    days: z.number(),
  }),
  dateInput: z.string(),
})

export type ShareExpiryView = z.infer<typeof shareExpiryViewSchema>
export type SetShareLinkExpiryInput = z.infer<typeof setShareLinkExpirySchema>

export type ShareLinkRowKind = 'invoice' | 'quote' | 'inspection' | 'statusReport'
export type ShareLinkStatusFilter = 'active' | 'expired' | 'all'

export interface ShareLinkRow {
  kind: ShareLinkRowKind
  id: string
  token: string
  label: string
  detail: string
  customer: string
  href: string
  sharedAt: string | null
  viewCount: number | null
  expiry: ShareExpiryView
}

export interface ShareLinkPage {
  organizationId: string
  rows: ShareLinkRow[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  counts: { active: number; expired: number }
}

export function shareLinkKey(row: Pick<ShareLinkRow, 'kind' | 'id'>): string {
  return `${row.kind}:${row.id}`
}
