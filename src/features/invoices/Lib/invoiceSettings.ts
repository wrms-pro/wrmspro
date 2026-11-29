/**
 * The workshop settings that appear on an invoice.
 *
 * Built in three places -- the share page the customer reads and both invoice
 * PDF builders -- and the three did not agree. Both PDF builders read
 * `showBankAccount === 'true'`, defaulting an unset toggle to **off**, while
 * the share page, the invoice view and the settings preview all read
 * `!== 'false'`, defaulting it to **on**.
 *
 * None of these keys is ever written with a default: the settings schema has
 * them `.optional()` and nothing seeds them. So for any workshop that entered
 * a bank account and never touched the toggle -- there is no reason to touch
 * it, the preview already shows the account -- the details appeared on the web
 * page and were missing from the PDF the customer actually pays from.
 *
 * Unified on `!== 'false'`, which is what the other four surfaces already did
 * and what the preview promises. A workshop that genuinely wants the details
 * hidden sets the toggle, and that still works.
 */

/** Matches `InvoiceSettingsProps` in the PDF components, with nothing optional. */
export interface InvoiceDocumentSettings {
  bankAccount: string
  orgNumber: string
  orgNumberLabel: string
  paymentTerms: string
  footerNote: string
  showBankAccount: boolean
  showOrgNumber: boolean
  dueDays: number
  currencyCode: string
  currencyFormat: 'symbol' | 'code'
  unitSystem: string
  dateFormat: string | undefined
  timezone: string | undefined
}

export function readInvoiceSettings(settingsMap: Record<string, string>): InvoiceDocumentSettings {
  return {
    bankAccount: settingsMap['invoice.bankAccount'] || '',
    orgNumber: settingsMap['invoice.orgNumber'] || '',
    orgNumberLabel:
      settingsMap['workshop.orgNumberLabel'] || settingsMap['invoice.orgNumberLabel'] || '',
    paymentTerms: settingsMap['invoice.paymentTerms'] || '',
    footerNote: settingsMap['invoice.footerNote'] || '',
    // Absent means shown. See the note above: these keys are never seeded.
    showBankAccount: settingsMap['invoice.showBankAccount'] !== 'false',
    showOrgNumber: settingsMap['invoice.showOrgNumber'] !== 'false',
    dueDays: Number(settingsMap['invoice.dueDays']) || 0,
    currencyCode: settingsMap['workshop.currencyCode'] || 'AUD',
    currencyFormat: settingsMap['workshop.currencyFormat'] === 'code' ? 'code' : 'symbol',
    unitSystem: settingsMap['workshop.unitSystem'] || 'metric',
    dateFormat: settingsMap['workshop.dateFormat'] || undefined,
    timezone: settingsMap['workshop.timezone'] || undefined,
  }
}
