/**
 * What prints on an invoice, and what happens when nobody has said.
 *
 * This was built three times. Both PDF builders read `=== 'true'` and the
 * share page read `!== 'false'`, so an unset toggle meant opposite things
 * depending on which document the customer was looking at.
 */
import { describe, expect, it } from 'vitest'
import { readInvoiceSettings } from '@/features/invoices/Lib/invoiceSettings'

describe('readInvoiceSettings', () => {
  describe('a workshop that has never touched the toggles', () => {
    // The defect this replaced. None of these keys is ever seeded, and the
    // settings preview shows the bank account, so an untouched toggle is the
    // normal state -- not an edge case.
    const settings = readInvoiceSettings({ 'invoice.bankAccount': 'GB33 BUKB 2020 1555 5555 55' })

    it('prints the bank account it was given', () => {
      expect(
        settings.showBankAccount,
        'the customer pays from this document; the account has to be on it'
      ).toBe(true)
    })

    it('prints the org number', () => {
      expect(settings.showOrgNumber).toBe(true)
    })
  })

  describe('a workshop that turned them off', () => {
    const settings = readInvoiceSettings({
      'invoice.showBankAccount': 'false',
      'invoice.showOrgNumber': 'false',
    })

    it('honours the bank account toggle', () => {
      expect(settings.showBankAccount).toBe(false)
    })

    it('honours the org number toggle', () => {
      expect(settings.showOrgNumber).toBe(false)
    })
  })

  it('treats an explicit true as true', () => {
    expect(readInvoiceSettings({ 'invoice.showBankAccount': 'true' }).showBankAccount).toBe(true)
  })

  describe('defaults for an empty workshop', () => {
    const settings = readInvoiceSettings({})

    it.each([
      ['bankAccount', ''],
      ['orgNumber', ''],
      ['paymentTerms', ''],
      ['footerNote', ''],
      ['currencyCode', 'USD'],
      ['currencyFormat', 'symbol'],
      ['unitSystem', 'imperial'],
    ])('%s defaults to %s', (field, expected) => {
      expect(settings[field as keyof typeof settings]).toBe(expected)
    })

    it('has no due days', () => {
      expect(settings.dueDays).toBe(0)
    })

    it('leaves date format and timezone unset rather than guessing', () => {
      expect(settings.dateFormat).toBeUndefined()
      expect(settings.timezone).toBeUndefined()
    })
  })

  describe('values that are present', () => {
    const settings = readInvoiceSettings({
      'invoice.dueDays': '30',
      'workshop.currencyCode': 'NOK',
      'workshop.currencyFormat': 'code',
      'workshop.unitSystem': 'metric',
      'workshop.dateFormat': 'dd/MM/yyyy',
      'workshop.timezone': 'Europe/Oslo',
    })

    it('reads them through', () => {
      expect(settings).toMatchObject({
        dueDays: 30,
        currencyCode: 'NOK',
        currencyFormat: 'code',
        unitSystem: 'metric',
        dateFormat: 'dd/MM/yyyy',
        timezone: 'Europe/Oslo',
      })
    })

    it('falls back to symbol for a currency format it does not recognise', () => {
      expect(readInvoiceSettings({ 'workshop.currencyFormat': 'nonsense' }).currencyFormat).toBe(
        'symbol'
      )
    })

    it('treats unparseable due days as none, rather than NaN on the invoice', () => {
      expect(readInvoiceSettings({ 'invoice.dueDays': 'soon' }).dueDays).toBe(0)
    })
  })
})
