import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/invoice-utils', () => ({
  resolveInvoicePrefix: () => '2026-',
}))

const mockTx: any = {
  appSetting: {
    createMany: vi.fn().mockResolvedValue({ count: 14 }),
  },
  workBay: {
    create: vi
      .fn()
      .mockImplementation((args: any) =>
        Promise.resolve({ id: `bay-${Math.random()}`, ...args.data })
      ),
  },
  technician: {
    create: vi
      .fn()
      .mockImplementation((args: any) =>
        Promise.resolve({ id: `tech-${Math.random()}`, ...args.data })
      ),
  },
  supplier: {
    create: vi
      .fn()
      .mockImplementation((args: any) =>
        Promise.resolve({ id: `sup-${Math.random()}`, ...args.data })
      ),
  },
  inventoryPart: {
    create: vi
      .fn()
      .mockImplementation((args: any) =>
        Promise.resolve({ id: `part-${Math.random()}`, ...args.data })
      ),
  },
  customer: {
    create: vi
      .fn()
      .mockImplementation((args: any) =>
        Promise.resolve({ id: `cust-${Math.random()}`, ...args.data })
      ),
  },
  vehicle: {
    create: vi
      .fn()
      .mockImplementation((args: any) =>
        Promise.resolve({ id: `veh-${Math.random()}`, ...args.data })
      ),
  },
  serviceRecord: {
    create: vi
      .fn()
      .mockImplementation((args: any) =>
        Promise.resolve({ id: `wo-${Math.random()}`, ...args.data })
      ),
  },
  invoice: {
    create: vi
      .fn()
      .mockImplementation((args: any) =>
        Promise.resolve({ id: `inv-${Math.random()}`, ...args.data })
      ),
  },
  payment: {
    create: vi
      .fn()
      .mockImplementation((args: any) =>
        Promise.resolve({ id: `pay-${Math.random()}`, ...args.data })
      ),
  },
  quote: {
    create: vi
      .fn()
      .mockImplementation((args: any) =>
        Promise.resolve({ id: `quote-${Math.random()}`, ...args.data })
      ),
  },
  inspection: {
    create: vi
      .fn()
      .mockImplementation((args: any) =>
        Promise.resolve({ id: `insp-${Math.random()}`, ...args.data })
      ),
  },
  inspectionItem: {
    createMany: vi.fn().mockResolvedValue({ count: 10 }),
  },
  reminder: {
    createMany: vi.fn().mockResolvedValue({ count: 2 }),
  },
}

vi.mock('@/lib/db', () => ({
  db: {
    $transaction: vi.fn((cb: any) => cb(mockTx)),
  },
}))

import { seedSampleData } from '@/features/onboarding/Lib/sampleData'
import { PLAN_FEATURES, planForSubscription } from '@/lib/features'

describe('Comprehensive Onboarding Demo Sandbox Seeding', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const dummyTemplate = {
    id: 'tmpl-1',
    severityScale: 'traffic_light',
    country: 'AU',
    sections: [
      {
        name: 'Under Hood',
        code: 'UH',
        items: [
          {
            name: 'Engine Oil Level & Quality',
            description: null,
            code: 'UH-1',
            sortOrder: 1,
            inputType: 'condition',
            unit: null,
            minValue: null,
            maxValue: null,
            choices: [],
            required: true,
            photoRequired: false,
            defaultSeverity: null,
            defectSuggestions: ['Low oil', 'Dark oil'],
          },
          {
            name: 'Brake Fluid Moisture Level',
            description: null,
            code: 'UH-2',
            sortOrder: 2,
            inputType: 'condition',
            unit: '%',
            minValue: 0,
            maxValue: 4,
            choices: [],
            required: true,
            photoRequired: false,
            defaultSeverity: null,
            defectSuggestions: ['Moisture > 3%'],
          },
          {
            name: 'Drive Belts Condition',
            description: null,
            code: 'UH-3',
            sortOrder: 3,
            inputType: 'condition',
            unit: null,
            minValue: null,
            maxValue: null,
            choices: [],
            required: true,
            photoRequired: false,
            defaultSeverity: null,
            defectSuggestions: ['Glazed belt', 'Cracking'],
          },
        ],
      },
    ],
  }

  const mockTranslator = ((key: string) => `[${key}]`) as any

  it('populates every major workshop feature with interconnected Australian records', async () => {
    const orgId = 'org-demo-sandbox'
    const userId = 'user-owner'

    const result = await seedSampleData(orgId, userId, mockTranslator, dummyTemplate)

    // 1. Verify Workshop Settings
    expect(mockTx.appSetting.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({
            key: 'workshop.address',
            value: expect.stringContaining('Camperdown NSW'),
          }),
          expect.objectContaining({ key: 'invoice.orgNumber', value: '51 824 753 556' }),
          expect.objectContaining({ key: 'workshop.defaultTaxRate', value: '10' }),
          expect.objectContaining({ key: 'workshop.taxLabel', value: 'GST' }),
        ]),
      })
    )

    // 2. Verify Work Bays & Technicians
    expect(mockTx.workBay.create).toHaveBeenCalledTimes(3)
    expect(mockTx.technician.create).toHaveBeenCalledTimes(3)
    expect(result.technicians).toHaveLength(3)

    // 3. Verify Suppliers & Inventory
    expect(mockTx.supplier.create).toHaveBeenCalledTimes(3)
    expect(result.suppliers).toHaveLength(3)
    expect(mockTx.inventoryPart.create).toHaveBeenCalledTimes(12)
    expect(result.inventoryParts).toHaveLength(12)

    // 4. Verify Customers & Vehicles
    expect(mockTx.customer.create).toHaveBeenCalledTimes(7)
    expect(result.customers).toHaveLength(7)
    expect(mockTx.vehicle.create).toHaveBeenCalledTimes(8)
    expect(result.vehicles).toHaveLength(8)

    // 5. Verify Work Orders (ServiceRecords)
    expect(mockTx.serviceRecord.create).toHaveBeenCalledTimes(7)
    expect(result.serviceRecords).toHaveLength(7)

    // 6. Verify Invoices (Paid, Unpaid, Overdue) & Payments
    expect(mockTx.invoice.create).toHaveBeenCalledTimes(3)
    expect(result.invoices).toHaveLength(3)
    expect(mockTx.payment.create).toHaveBeenCalledTimes(1)

    // 7. Verify Quotes & Inspections
    expect(mockTx.quote.create).toHaveBeenCalledTimes(3)
    expect(result.quotes).toHaveLength(3)
    expect(mockTx.inspection.create).toHaveBeenCalledTimes(2)
    expect(result.inspections).toHaveLength(2)

    // 8. Verify Reminders
    expect(mockTx.reminder.createMany).toHaveBeenCalledTimes(1)
  })

  it('verifies that top-tier trial features unlock all permissions without paywalls', () => {
    // When the organization is provisioned with 'large' plan trial:
    const largeSubscription = {
      status: 'trialing',
      currentPeriodEnd: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      plan: { name: 'large' },
      extraUsers: 0,
    }

    const plan = planForSubscription(largeSubscription)
    expect(plan).toBe('large')

    const features = PLAN_FEATURES[plan]
    expect(features.reports).toBe(true)
    expect(features.tireHotel).toBe(true)
    expect(features.customTemplates).toBe(true)
    expect(features.payments).toBe(true)
    expect(features.api).toBe(true)
    expect(features.sms).toBe(true)
    expect(features.whatsapp).toBe(true)
    expect(features.ai).toBe(true)
    expect(features.customerPortal).toBe(true)
    expect(features.customFields).toBe(true)
    expect(features.maxCustomers).toBe(999999)
  })
})
