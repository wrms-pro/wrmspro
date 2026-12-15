/**
 * Explicit schema-safe column projections for Prisma queries that read tables
 * extended in additive migrations (e.g. `20261203120000_invoice_locking_shop_fee_snapshots`).
 *
 * When a production deploy lands ahead of `prisma migrate deploy`, implicit-column
 * `findMany`/`findFirst` queries emit `SELECT`s containing not-yet-created columns
 * and throw `P2022`. Selecting the baseline columns explicitly prevents `P2022` on
 * core read views (`/vehicles/[id]`, `/work-orders`) across zero-downtime rollouts.
 */

export const CORE_SERVICE_RECORD_SELECT = {
  id: true,
  title: true,
  description: true,
  type: true,
  status: true,
  cost: true,
  mileage: true,
  serviceDate: true,
  startDateTime: true,
  endDateTime: true,
  shopName: true,
  techName: true,
  parts: true,
  laborHours: true,
  diagnosticNotes: true,
  invoiceNotes: true,
  subtotal: true,
  taxRate: true,
  taxAmount: true,
  taxInclusive: true,
  totalAmount: true,
  invoiceNumber: true,
  invoiceDate: true,
  invoiceDueDate: true,
  discountType: true,
  discountValue: true,
  discountAmount: true,
  manuallyPaid: true,
  warrantyStatus: true,
  warrantyMonths: true,
  warrantyMileage: true,
  warrantyExpiresAt: true,
  warrantyNotes: true,
  conditionMapOnInvoice: true,
  customStatusId: true,
  customStatusSince: true,
  publicToken: true,
  sharedAt: true,
  viewCount: true,
  lastViewedAt: true,
  createdAt: true,
  updatedAt: true,
  tireSetId: true,
  vehicleId: true,
  customerId: true,
  inspectionId: true,
  organizationId: true,
  technicianId: true,
  workBayId: true,
  sortOrder: true,
} as const

export const CORE_QUOTE_SELECT = {
  id: true,
  quoteNumber: true,
  title: true,
  description: true,
  status: true,
  validUntil: true,
  subtotal: true,
  taxRate: true,
  taxAmount: true,
  taxInclusive: true,
  discountType: true,
  discountValue: true,
  discountAmount: true,
  totalAmount: true,
  notes: true,
  warrantyStatus: true,
  warrantyMonths: true,
  warrantyMileage: true,
  warrantyNotes: true,
  publicToken: true,
  sharedAt: true,
  viewCount: true,
  lastViewedAt: true,
  customerMessage: true,
  convertedToId: true,
  createdAt: true,
  updatedAt: true,
  userId: true,
  organizationId: true,
  customerId: true,
  tireSetId: true,
  vehicleId: true,
  inspectionId: true,
} as const

export function isSchemaDriftError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const code = (error as { code?: unknown }).code
  return code === 'P2022' || code === 'P2021'
}
