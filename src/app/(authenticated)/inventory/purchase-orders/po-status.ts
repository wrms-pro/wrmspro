/**
 * Purchase order statuses, and how each one looks.
 *
 * The column is a bare `String` with the vocabulary in a doc comment on the
 * model — the same shape as every other status in this schema, and the same
 * reason `work-order-status.ts` exists. This is the list the UI renders and
 * the badge each one gets; the transitions are enforced server-side in
 * `purchaseOrderActions`, which refuses to send anything but a draft and to
 * receive against a cancelled order.
 */
export const PURCHASE_ORDER_STATUSES = [
  'draft',
  'sent',
  'partial',
  'received',
  'cancelled',
] as const

export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number]

/** Badge variant per status. `partial` is the one worth noticing on a list. */
export const PO_STATUS_VARIANT: Record<
  PurchaseOrderStatus,
  'default' | 'secondary' | 'outline' | 'destructive'
> = {
  draft: 'outline',
  sent: 'secondary',
  partial: 'default',
  received: 'secondary',
  cancelled: 'destructive',
}
