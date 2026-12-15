import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { getSupplierWorkOrderLayout } from '@/features/settings/Schema/invoiceLayoutSchema'
import { QuotePDF } from '@/features/quotes/Components/QuotePDF'

vi.mock('@react-pdf/renderer', () => ({
  Document: ({ children }: { children?: React.ReactNode }) => (
    <div data-testid="pdf-doc">{children}</div>
  ),
  Page: ({ children }: { children?: React.ReactNode }) => (
    <div data-testid="pdf-page">{children}</div>
  ),
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  Image: () => null,
  StyleSheet: {
    create: <T extends Record<string, unknown>>(styles: T) => styles,
  },
}))

const baseQuoteData = {
  quoteNumber: 'QT-2026-0042',
  title: '100,000km Logbook Service',
  description: null,
  status: 'sent',
  createdAt: new Date('2026-12-01T00:00:00Z'),
  validUntil: new Date('2026-12-31T00:00:00Z'),
  subtotal: 500,
  discountType: null,
  discountValue: 0,
  discountAmount: 0,
  taxRate: 10,
  taxInclusive: false,
  taxAmount: 50,
  totalAmount: 550,
  notes: null,
  terms: null,
  customer: {
    name: 'Sam Taylor',
    email: 'sam@example.com.au',
    phone: '0400 111 222',
    address: '10 George St, Sydney NSW 2000',
    company: null,
    taxId: null,
  },
  vehicle: {
    make: 'Toyota',
    model: 'Hilux',
    year: 2022,
    vin: 'JTEBU14R100000001',
    licensePlate: 'NSW123',
  },
  partItems: [],
  laborItems: [{ description: 'Logbook inspection', hours: 2, rate: 250, total: 500 }],
}

describe('Quote supplier block (#725) & print hardening (#729)', () => {
  it('prints supplier identity and ABN on quotes while keeping bank details off unless enabled', () => {
    const layout = getSupplierWorkOrderLayout()
    render(
      <QuotePDF
        data={baseQuoteData}
        layoutConfig={layout}
        supplier={{
          companyName: 'Sydney Auto Care Pty Ltd',
          orgNumber: '12 345 678 901',
          orgNumberLabel: 'ABN',
          address: '100 George Street, Sydney NSW 2000',
          phone: '0434 930 437',
          email: 'support@wrmspro.com.au',
          bankAccount: 'BSB 062-000 Acc 12345678',
          showBankAccount: true,
          showOrgNumber: true,
        }}
      />
    )

    expect(screen.getByText('Supplier')).toBeInTheDocument()
    expect(screen.getByText('Sydney Auto Care Pty Ltd')).toBeInTheDocument()
    expect(screen.getByText('ABN: 12 345 678 901')).toBeInTheDocument()
    expect(screen.queryByText(/BSB 062-000/)).toBeNull()
    expect(screen.queryByText(/Payment Reference: QT-2026-0042/)).toBeNull()
  })

  it('includes bank account and quote number reference once enabled in layout and settings', () => {
    const layout = getSupplierWorkOrderLayout()
    const bankSection = layout.sections.find((s) => s.id === 'bank_account')
    const bankField = bankSection?.fields?.find((f) => f.id === 'bank_account')
    if (bankField) bankField.visible = true

    render(
      <QuotePDF
        data={baseQuoteData}
        layoutConfig={layout}
        supplier={{
          companyName: 'Sydney Auto Care Pty Ltd',
          orgNumber: '12 345 678 901',
          orgNumberLabel: 'ABN',
          bankAccount: 'BSB 062-000 Acc 12345678',
          showBankAccount: true,
          showOrgNumber: true,
        }}
      />
    )

    expect(screen.getByText('Bank Account: BSB 062-000 Acc 12345678')).toBeInTheDocument()
    expect(screen.getByText('Payment Reference: QT-2026-0042')).toBeInTheDocument()
  })

  it('provides a supplier work order layout preset pairing supplier left and customer right without bank details', () => {
    const preset = getSupplierWorkOrderLayout()
    const bank = preset.sections.find((s) => s.id === 'bank_account')
    const customer = preset.sections.find((s) => s.id === 'customer')

    expect(bank).toBeDefined()
    expect(bank?.visible).toBe(true)
    expect(bank?.column).toBe('left')
    expect(bank?.fields?.find((f) => f.id === 'org_number')?.visible).toBe(true)
    expect(bank?.fields?.find((f) => f.id === 'bank_account')?.visible).toBe(false)
    expect(customer?.column).toBe('right')
  })

  it('configures 10mm @page print margins and hides interactive share chrome with updated branding URL', () => {
    const root = process.cwd()
    const css = readFileSync(join(root, 'src/app/globals.css'), 'utf8')
    const invoiceView = readFileSync(
      join(root, 'src/app/(public)/share/invoice/[orgId]/[token]/invoice-view.tsx'),
      'utf8'
    )
    const quoteView = readFileSync(
      join(root, 'src/app/(public)/share/quote/[orgId]/[token]/quote-view.tsx'),
      'utf8'
    )
    const inspectionView = readFileSync(
      join(root, 'src/app/(public)/share/inspection/[orgId]/[token]/inspection-view.tsx'),
      'utf8'
    )

    expect(css).toContain('@page')
    expect(css).toContain('margin: 10mm')
    expect(invoiceView).toContain('print:hidden')
    expect(quoteView).toContain('print:hidden')
    expect(inspectionView).toContain('print:hidden')
    expect(invoiceView).not.toContain('https://wrms.com')
    expect(quoteView).not.toContain('https://wrms.com')
    expect(inspectionView).not.toContain('https://wrms.com')
  })
})
