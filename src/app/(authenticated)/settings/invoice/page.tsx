import { getSettings } from '@/features/settings/Actions/settingsActions'
import { getLayoutData } from '@/lib/get-layout-data'
import { getFeatures } from '@/lib/features'
import { withTenant } from '@/lib/tenant-db'
import {
  getInvoiceLayoutConfig,
  getQuoteLayoutConfig,
} from '@/features/settings/Actions/invoiceLayoutActions'
import { getFieldDefinitions } from '@/features/custom-fields/Actions/customFieldActions'
import {
  countLegacySentInvoices,
  countLockedInvoices,
} from '@/features/invoices/Actions/legacyDocumentActions'
import { redirect } from 'next/navigation'
import { InvoiceSettings } from './invoice-settings'

/**
 * This page was the slowest in Settings: five round trips in sequence
 * (layout data, features, a batch of four, a customer count, then a single
 * app setting), each paying the full latency of the one before it. None of
 * the queries is slow -- they measure in single-digit milliseconds -- so the
 * time was almost entirely spent waiting in series, which is what makes a
 * cold start feel like a hang rather than a pause.
 *
 * Now: one batch, then one conditional batch.
 */
export default async function InvoiceSettingsPage() {
  const data = await getLayoutData()

  if (data.status === 'unauthenticated') redirect('/auth/sign-in')
  if (data.status === 'no-organization') redirect('/onboarding')

  // Nothing here depends on anything else here.
  const [
    features,
    result,
    invoiceLayoutResult,
    quoteLayoutResult,
    unnumberedCustomers,
    legacyResult,
    lockedResult,
  ] = await Promise.all([
    getFeatures(data.organizationId),
    getSettings(),
    getInvoiceLayoutConfig(),
    getQuoteLayoutConfig(),
    withTenant(data.organizationId, (tx) =>
      tx.customer.count({
        where: { organizationId: data.organizationId, customerNumber: null },
      })
    ),
    countLegacySentInvoices(),
    countLockedInvoices(),
  ])

  const settings = result.success && result.data ? result.data : {}

  // Only this one needed `features` first, so it is the only thing left in a
  // second step.
  const customFieldsResult = features.customFields
    ? await getFieldDefinitions()
    : { success: true as const, data: [] }
  const customFields =
    customFieldsResult.success && customFieldsResult.data ? customFieldsResult.data : []

  // `getSettings()` already returned every app setting for the organisation,
  // and `telegram.enabled` is one of them -- reading it back out of the map
  // costs nothing, where the dedicated findUnique cost a whole round trip.
  const telegramEnabled = features.telegram && settings['telegram.enabled'] === 'true'

  return (
    <InvoiceSettings
      settings={settings}
      unnumberedCustomers={unnumberedCustomers}
      legacyUnlockedInvoices={legacyResult.success ? (legacyResult.data ?? 0) : 0}
      lockedInvoicesCount={lockedResult.success ? (lockedResult.data ?? 0) : 0}
      initialInvoiceLayout={invoiceLayoutResult.success ? invoiceLayoutResult.data : undefined}
      initialQuoteLayout={quoteLayoutResult.success ? quoteLayoutResult.data : undefined}
      customFields={customFields}
      customFieldsEnabled={features.customFields ?? false}
      telegramEnabled={telegramEnabled}
    />
  )
}
