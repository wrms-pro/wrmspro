import { db } from '@/lib/db'
import { resolveInvoicePrefix } from '@/lib/invoice-utils'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import type { SampleDataIds } from './onboardingKeys'
import type { Translator } from './onboardingDefaults'

/** The slice of an inspection template the seed copies items from. */
interface TemplateForSeed {
  id: string
  severityScale: string
  country: string | null
  sections: {
    name: string
    code: string | null
    items: {
      name: string
      description: string | null
      code: string | null
      sortOrder: number
      inputType: string
      unit: string | null
      minValue: number | null
      maxValue: number | null
      choices: string[]
      required: boolean
      photoRequired: boolean
      defaultSeverity: string | null
      defectSuggestions: string[]
    }[]
  }[]
}

const daysAgo = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d
}

const daysAhead = (n: number) => daysAgo(-n)

/**
 * Seeds a comprehensive, realistic, fully interconnected Australian automotive workshop
 * dataset for a brand-new organization that selects the "Demo" sandbox experience during onboarding.
 *
 * Populates:
 * - Workshop details (ABN, address, phone, email, slogan, logo)
 * - Work bays & Staff/Technicians with daily capacities
 * - Trusted parts suppliers & 12 realistic inventory parts
 * - 7 diverse Australian customers (private, trade & commercial fleet)
 * - 8 vehicles (Hilux, Ranger, i30, CX-5, Golf, D-Max, Forester, RAV4 Hybrid)
 * - 7 work orders across pending, in-progress, and completed states with parts & labor
 * - 3 invoices (Paid, Unpaid, Overdue) with payment records
 * - 3 quotes (Approved, Sent, Draft)
 * - 2 inspections (1 completed multi-point check, 1 in-progress inspection)
 * - 2 upcoming service reminders for the calendar
 *
 * All data is strictly isolated to the newly provisioned organizationId.
 */
export async function seedSampleData(
  organizationId: string,
  userId: string,
  t: Translator,
  template: TemplateForSeed
): Promise<SampleDataIds> {
  const prefix = t('sample.prefix')
  const label = (name: string) => `${prefix} ${name}`
  const invoicePrefix = resolveInvoicePrefix('{year}-')
  const hourlyRate = 120

  return db.$transaction(async (tx) => {
    // ── 1. Workshop Settings & Details ──────────────────────────────────
    await tx.appSetting.createMany({
      data: [
        {
          organizationId,
          userId,
          key: SETTING_KEYS.WORKSHOP_ADDRESS,
          value: '14/88 Parramatta Road, Camperdown NSW 2050',
        },
        {
          organizationId,
          userId,
          key: SETTING_KEYS.WORKSHOP_PHONE,
          value: '+61 2 9550 1234',
        },
        {
          organizationId,
          userId,
          key: SETTING_KEYS.WORKSHOP_EMAIL,
          value: 'service@wrmspro.com.au',
        },
        {
          organizationId,
          userId,
          key: SETTING_KEYS.WORKSHOP_SLOGAN,
          value: "Sydney's Premier Mechanical & Diagnostic Specialists",
        },
        {
          organizationId,
          userId,
          key: SETTING_KEYS.ORG_NUMBER_LABEL,
          value: 'ABN',
        },
        {
          organizationId,
          userId,
          key: SETTING_KEYS.INVOICE_ORG_NUMBER,
          value: '51 824 753 556',
        },
        {
          organizationId,
          userId,
          key: SETTING_KEYS.COMPANY_LOGO,
          value: '/images/demo-logo.png',
        },
        {
          organizationId,
          userId,
          key: SETTING_KEYS.DEFAULT_TAX_RATE,
          value: '10',
        },
        {
          organizationId,
          userId,
          key: SETTING_KEYS.TAX_LABEL,
          value: 'GST',
        },
        {
          organizationId,
          userId,
          key: SETTING_KEYS.TAX_ENABLED,
          value: 'true',
        },
        {
          organizationId,
          userId,
          key: SETTING_KEYS.TAX_INCLUSIVE,
          value: 'false',
        },
        {
          organizationId,
          userId,
          key: SETTING_KEYS.CURRENCY_SYMBOL,
          value: '$',
        },
        {
          organizationId,
          userId,
          key: SETTING_KEYS.CURRENCY_CODE,
          value: 'AUD',
        },
        {
          organizationId,
          userId,
          key: SETTING_KEYS.DEFAULT_LABOR_RATE,
          value: '120',
        },
      ],
      skipDuplicates: true,
    })

    // ── 2. Work Bays ────────────────────────────────────────────────────
    const bay1 = await tx.workBay.create({
      data: {
        name: 'Bay 1 — Express Service Lift',
        color: '#3b82f6',
        sortOrder: 0,
        dailyCapacity: 480,
        organizationId,
      },
    })
    const bay2 = await tx.workBay.create({
      data: {
        name: 'Bay 2 — Diagnostic & Electrical',
        color: '#10b981',
        sortOrder: 1,
        dailyCapacity: 480,
        organizationId,
      },
    })
    const bay3 = await tx.workBay.create({
      data: {
        name: 'Bay 3 — 4WD & Commercial Hoist',
        color: '#f59e0b',
        sortOrder: 2,
        dailyCapacity: 480,
        organizationId,
      },
    })

    // ── 3. Technicians ──────────────────────────────────────────────────
    const tech1 = await tx.technician.create({
      data: {
        name: 'Jake Miller (Lead Diagnostic Tech)',
        color: '#3b82f6',
        dailyCapacity: 480,
        sortOrder: 0,
        organizationId,
      },
    })
    const tech2 = await tx.technician.create({
      data: {
        name: 'Sarah Chen (Master Mechanic)',
        color: '#10b981',
        dailyCapacity: 480,
        sortOrder: 1,
        organizationId,
      },
    })
    const tech3 = await tx.technician.create({
      data: {
        name: 'Tom Davies (Service Technician)',
        color: '#f59e0b',
        dailyCapacity: 420,
        sortOrder: 2,
        organizationId,
      },
    })

    // ── 4. Suppliers ────────────────────────────────────────────────────
    const supProParts = await tx.supplier.create({
      data: {
        name: 'Pro Parts Australia',
        contactName: 'Dave Jenkins',
        phone: '+61 2 9648 1122',
        email: 'orders@propartsaus.com.au',
        address: '12 Vore Street, Silverwater NSW 2128',
        organizationId,
      },
    })
    const supOzParts = await tx.supplier.create({
      data: {
        name: 'Oz Parts Express',
        contactName: 'Mark Taylor',
        phone: '+61 2 9748 3344',
        email: 'sales@ozpartsexpress.com.au',
        address: '45 Marigold Street, Revesby NSW 2212',
        organizationId,
      },
    })
    const supNational = await tx.supplier.create({
      data: {
        name: 'National Auto Spares',
        contactName: 'Linda Scott',
        phone: '+61 2 9822 5566',
        email: 'trade@nationalauto.com.au',
        address: '8 Anderson Road, Smeaton Grange NSW 2567',
        organizationId,
      },
    })

    // ── 5. Inventory Parts ──────────────────────────────────────────────
    const partsData = [
      {
        partNumber: 'BPF-HILUX-01',
        name: 'Bendix 4WD Heavy Duty Front Brake Pads',
        category: 'Brakes',
        quantity: 8,
        minQuantity: 2,
        unit: 'set',
        unitCost: 48,
        sellPrice: 95,
        location: 'Aisle 1 - Shelf B2',
        supplierId: supProParts.id,
      },
      {
        partNumber: 'BPR-HILUX-02',
        name: 'Bendix Heavy Duty Rear Brake Shoes',
        category: 'Brakes',
        quantity: 6,
        minQuantity: 2,
        unit: 'set',
        unitCost: 42,
        sellPrice: 85,
        location: 'Aisle 1 - Shelf B3',
        supplierId: supProParts.id,
      },
      {
        partNumber: 'OIL-5W30-5L',
        name: 'Castrol EDGE 5W-30 Full Synthetic Oil 5L',
        category: 'Fluids & Oils',
        quantity: 16,
        minQuantity: 4,
        unit: 'bottle',
        unitCost: 36,
        sellPrice: 68,
        location: 'Fluids Bay - Rack 1',
        supplierId: supNational.id,
      },
      {
        partNumber: 'OIL-10W40-20L',
        name: 'Penrite HPR 10 Semi Synthetic Oil 20L Drum',
        category: 'Fluids & Oils',
        quantity: 4,
        minQuantity: 1,
        unit: 'drum',
        unitCost: 120,
        sellPrice: 210,
        location: 'Bulk Oil Storage',
        supplierId: supNational.id,
      },
      {
        partNumber: 'FLT-OF-TY01',
        name: 'Ryco Z418 Heavy Duty Oil Filter',
        category: 'Filters',
        quantity: 24,
        minQuantity: 6,
        unit: 'pcs',
        unitCost: 8.5,
        sellPrice: 22,
        location: 'Aisle 2 - Shelf A1',
        supplierId: supProParts.id,
      },
      {
        partNumber: 'FLT-AF-FD02',
        name: 'Ryco A1545 High Flow Engine Air Filter',
        category: 'Filters',
        quantity: 12,
        minQuantity: 3,
        unit: 'pcs',
        unitCost: 16,
        sellPrice: 38,
        location: 'Aisle 2 - Shelf A3',
        supplierId: supProParts.id,
      },
      {
        partNumber: 'FLT-CF-HY03',
        name: 'Ryco RCA182M Antibacterial Cabin Air Filter',
        category: 'Filters',
        quantity: 10,
        minQuantity: 3,
        unit: 'pcs',
        unitCost: 18,
        sellPrice: 42,
        location: 'Aisle 2 - Shelf B1',
        supplierId: supOzParts.id,
      },
      {
        partNumber: 'SPK-IR-NGK',
        name: 'NGK Laser Iridium Spark Plug Set of 4',
        category: 'Ignition',
        quantity: 15,
        minQuantity: 4,
        unit: 'set',
        unitCost: 32,
        sellPrice: 75,
        location: 'Aisle 3 - Shelf C2',
        supplierId: supOzParts.id,
      },
      {
        partNumber: 'BAT-CENT-75D',
        name: 'Century Ultra Hi-Performance 12V Battery 680CCA',
        category: 'Electrical',
        quantity: 5,
        minQuantity: 2,
        unit: 'pcs',
        unitCost: 115,
        sellPrice: 215,
        location: 'Battery Stand',
        supplierId: supNational.id,
      },
      {
        partNumber: 'WPR-BOSCH-AER',
        name: 'Bosch Aerotwin 24"/18" Wiper Blade Pair',
        category: 'Wipers',
        quantity: 14,
        minQuantity: 4,
        unit: 'set',
        unitCost: 16,
        sellPrice: 38,
        location: 'Showroom Rack 2',
        supplierId: supOzParts.id,
      },
      {
        partNumber: 'FLD-BF4-BEND',
        name: 'Bendix High Performance DOT 4 Brake Fluid 1L',
        category: 'Fluids & Oils',
        quantity: 12,
        minQuantity: 3,
        unit: 'bottle',
        unitCost: 12,
        sellPrice: 26,
        location: 'Fluids Bay - Shelf 2',
        supplierId: supProParts.id,
      },
      {
        partNumber: 'CLT-CAST-5L',
        name: 'Castrol Radicool Premix Long Life Coolant 5L',
        category: 'Fluids & Oils',
        quantity: 8,
        minQuantity: 2,
        unit: 'bottle',
        unitCost: 24,
        sellPrice: 52,
        location: 'Fluids Bay - Shelf 3',
        supplierId: supNational.id,
      },
    ]

    const createdParts = await Promise.all(
      partsData.map((part) =>
        tx.inventoryPart.create({
          data: {
            ...part,
            userId,
            organizationId,
          },
        })
      )
    )

    // ── 6. Customers ────────────────────────────────────────────────────
    const cMetro = await tx.customer.create({
      data: {
        name: label('Metro Fleet Logistics'),
        customerNumber: '1',
        company: label('Metro Fleet Logistics Pty Ltd'),
        email: 'fleet.sample@example.com.au',
        phone: '+61 2 9550 8899',
        address: '72 Bourke Road, Alexandria NSW 2015',
        userId,
        organizationId,
      },
    })

    const cLachlan = await tx.customer.create({
      data: {
        name: label('Lachlan Smith'),
        customerNumber: '2',
        email: 'lachlan.sample@example.com.au',
        phone: '+61 412 345 678',
        address: '45 Crown Street, Wollongong NSW 2500',
        userId,
        organizationId,
      },
    })

    const cEmily = await tx.customer.create({
      data: {
        name: label('Emily Watson'),
        customerNumber: '3',
        email: 'emily.sample@example.com.au',
        phone: '+61 423 456 789',
        address: '18 Campbell Street, Surry Hills NSW 2010',
        userId,
        organizationId,
      },
    })

    const cDavid = await tx.customer.create({
      data: {
        name: label('David Wilson'),
        customerNumber: '4',
        email: 'david.sample@example.com.au',
        phone: '+61 434 567 890',
        address: '82 Church Street, Parramatta NSW 2150',
        userId,
        organizationId,
      },
    })

    const cChloe = await tx.customer.create({
      data: {
        name: label('Chloe Taylor'),
        customerNumber: '5',
        email: 'chloe.sample@example.com.au',
        phone: '+61 445 678 901',
        address: '12 Hall Street, Bondi Beach NSW 2026',
        userId,
        organizationId,
      },
    })

    const cLiam = await tx.customer.create({
      data: {
        name: label("Liam O'Connor"),
        customerNumber: '6',
        email: 'liam.sample@example.com.au',
        phone: '+61 456 789 012',
        address: '94 Pacific Highway, North Sydney NSW 2060',
        userId,
        organizationId,
      },
    })

    const cJessica = await tx.customer.create({
      data: {
        name: label('Jessica Miller'),
        customerNumber: '7',
        email: 'jessica.sample@example.com.au',
        phone: '+61 467 890 123',
        address: '33 The Corso, Manly NSW 2095',
        userId,
        organizationId,
      },
    })

    // ── 7. Vehicles ─────────────────────────────────────────────────────
    const vHilux = await tx.vehicle.create({
      data: {
        make: 'Toyota',
        model: 'Hilux SR5 Dual-Cab',
        year: 2021,
        licensePlate: 'NSW-402X',
        vin: 'MR0HA3CD800123456',
        mileage: 68400,
        fuelType: 'diesel',
        customerId: cMetro.id,
        userId,
        organizationId,
      },
    })

    const vRanger = await tx.vehicle.create({
      data: {
        make: 'Ford',
        model: 'Ranger Wildtrak 2.0 Bi-Turbo',
        year: 2022,
        licensePlate: 'AU-889Y',
        vin: 'MNBUMFF5000789012',
        mileage: 42100,
        fuelType: 'diesel',
        customerId: cLachlan.id,
        userId,
        organizationId,
      },
    })

    const vi30 = await tx.vehicle.create({
      data: {
        make: 'Hyundai',
        model: 'i30 N-Line Hatch',
        year: 2020,
        licensePlate: 'SYD-112B',
        vin: 'KMHD851CB00345678',
        mileage: 54800,
        fuelType: 'gasoline',
        customerId: cEmily.id,
        userId,
        organizationId,
      },
    })

    const vCX5 = await tx.vehicle.create({
      data: {
        make: 'Mazda',
        model: 'CX-5 Touring AWD',
        year: 2019,
        licensePlate: 'WOL-773K',
        vin: 'JM0KF4WLA00456789',
        mileage: 82300,
        fuelType: 'gasoline',
        customerId: cDavid.id,
        userId,
        organizationId,
      },
    })

    const vGolf = await tx.vehicle.create({
      data: {
        make: 'Volkswagen',
        model: 'Golf 110TSI Highline',
        year: 2018,
        licensePlate: 'MEL-994Z',
        vin: 'WVWZZZAUZJP056789',
        mileage: 91200,
        fuelType: 'gasoline',
        customerId: cChloe.id,
        userId,
        organizationId,
      },
    })

    const vDMax = await tx.vehicle.create({
      data: {
        make: 'Isuzu',
        model: 'D-Max X-Terrain',
        year: 2023,
        licensePlate: 'FLEET-01',
        vin: 'MPATFS87J00678901',
        mileage: 28500,
        fuelType: 'diesel',
        customerId: cMetro.id,
        userId,
        organizationId,
      },
    })

    const vForester = await tx.vehicle.create({
      data: {
        make: 'Subaru',
        model: 'Forester 2.5i-S AWD',
        year: 2021,
        licensePlate: 'ACT-332M',
        vin: 'JF2SK9LC000789012',
        mileage: 49000,
        fuelType: 'gasoline',
        customerId: cLiam.id,
        userId,
        organizationId,
      },
    })

    const vRAV4 = await tx.vehicle.create({
      data: {
        make: 'Toyota',
        model: 'RAV4 Cruiser Hybrid',
        year: 2022,
        licensePlate: 'NSW-551H',
        vin: 'JTMDFREV000890123',
        mileage: 38700,
        fuelType: 'hybrid',
        customerId: cJessica.id,
        userId,
        organizationId,
      },
    })

    // ── 8. Work Orders ──────────────────────────────────────────────────
    // WO 1: Completed, Invoiced & Paid (Hilux)
    const wo1Labor = 2.5 * hourlyRate // 300
    const wo1Parts = 95 + 68 + 22 // 185
    const wo1Subtotal = wo1Labor + wo1Parts // 485
    const wo1Tax = Math.round(wo1Subtotal * 0.1 * 100) / 100 // 48.5
    const wo1Total = wo1Subtotal + wo1Tax // 533.5
    const wo1 = await tx.serviceRecord.create({
      data: {
        title: label('70,000km Major Service & Front Brake Overhaul'),
        type: 'maintenance',
        status: 'completed',
        mileage: 68400,
        serviceDate: daysAgo(10),
        invoiceDate: daysAgo(10),
        invoiceNumber: `${invoicePrefix}1001`,
        subtotal: wo1Subtotal,
        taxRate: 10,
        taxAmount: wo1Tax,
        totalAmount: wo1Total,
        cost: 240,
        manuallyPaid: true,
        vehicleId: vHilux.id,
        technicianId: tech1.id,
        workBayId: bay1.id,
        organizationId,
        partItems: {
          create: [
            {
              name: 'Bendix 4WD Heavy Duty Front Brake Pads',
              quantity: 1,
              unit: 'set',
              unitPrice: 95,
              total: 95,
            },
            {
              name: 'Castrol EDGE 5W-30 Full Synthetic Oil 5L',
              quantity: 1,
              unit: 'bottle',
              unitPrice: 68,
              total: 68,
            },
            {
              name: 'Ryco Z418 Heavy Duty Oil Filter',
              quantity: 1,
              unit: 'pcs',
              unitPrice: 22,
              total: 22,
            },
          ],
        },
        laborItems: {
          create: [
            {
              description: 'Comprehensive 70,000km Logbook Service',
              hours: 1.5,
              rate: hourlyRate,
              total: 180,
              pricingType: 'hourly',
            },
            {
              description: 'Front Disc Rotor & Brake Pad Replacement',
              hours: 1.0,
              rate: hourlyRate,
              total: 120,
              pricingType: 'hourly',
            },
          ],
        },
      },
    })

    // Invoice 1: Paid invoice linked to WO1
    const inv1 = await tx.invoice.create({
      data: {
        invoiceNumber: `${invoicePrefix}1001`,
        status: 'paid',
        subtotal: wo1Subtotal,
        taxRate: 10,
        taxAmount: wo1Tax,
        totalAmount: wo1Total,
        invoiceDate: daysAgo(10),
        invoiceDueDate: daysAgo(10),
        manuallyPaid: true,
        serviceRecordId: wo1.id,
        customerId: cMetro.id,
        organizationId,
      },
    })
    await tx.payment.create({
      data: {
        amount: wo1Total,
        date: daysAgo(10),
        method: 'bank_transfer',
        note: 'Direct deposit via EFT from Metro Fleet Logistics',
        serviceRecordId: wo1.id,
        invoiceId: inv1.id,
      },
    })

    // WO 2: In-Progress on Bay 1 (Ford Ranger)
    const wo2Labor = 1.5 * hourlyRate // 180
    const wo2Parts = 68 + 22 // 90
    const wo2Subtotal = wo2Labor + wo2Parts // 270
    const wo2Tax = Math.round(wo2Subtotal * 0.1 * 100) / 100 // 27
    const wo2Total = wo2Subtotal + wo2Tax // 297
    const wo2 = await tx.serviceRecord.create({
      data: {
        title: label('40,000km Scheduled Service & Multi-Point Inspection'),
        type: 'maintenance',
        status: 'in-progress',
        mileage: 42100,
        serviceDate: new Date(),
        startDateTime: new Date(),
        subtotal: wo2Subtotal,
        taxRate: 10,
        taxAmount: wo2Tax,
        totalAmount: wo2Total,
        cost: 130,
        vehicleId: vRanger.id,
        technicianId: tech1.id,
        workBayId: bay1.id,
        organizationId,
        partItems: {
          create: [
            {
              name: 'Castrol EDGE 5W-30 Full Synthetic Oil 5L',
              quantity: 1,
              unit: 'bottle',
              unitPrice: 68,
              total: 68,
            },
            {
              name: 'Ryco Z418 Heavy Duty Oil Filter',
              quantity: 1,
              unit: 'pcs',
              unitPrice: 22,
              total: 22,
            },
          ],
        },
        laborItems: {
          create: [
            {
              description: '40,000km Scheduled Factory Maintenance',
              hours: 1.5,
              rate: hourlyRate,
              total: 180,
              pricingType: 'hourly',
            },
          ],
        },
      },
    })

    // WO 3: In-Progress on Bay 2 (Mazda CX-5)
    const wo3Labor = 2.0 * hourlyRate // 240
    const wo3Parts = 75 + 38 // 113
    const wo3Subtotal = wo3Labor + wo3Parts // 353
    const wo3Tax = Math.round(wo3Subtotal * 0.1 * 100) / 100 // 35.3
    const wo3Total = wo3Subtotal + wo3Tax // 388.3
    const wo3 = await tx.serviceRecord.create({
      data: {
        title: label('Suspension Knock Diagnostics & Strut Bushing Replacement'),
        type: 'repair',
        status: 'in-progress',
        mileage: 82300,
        serviceDate: new Date(),
        startDateTime: new Date(),
        subtotal: wo3Subtotal,
        taxRate: 10,
        taxAmount: wo3Tax,
        totalAmount: wo3Total,
        cost: 160,
        vehicleId: vCX5.id,
        technicianId: tech2.id,
        workBayId: bay2.id,
        organizationId,
        partItems: {
          create: [
            {
              name: 'NGK Laser Iridium Spark Plug Set of 4',
              quantity: 1,
              unit: 'set',
              unitPrice: 75,
              total: 75,
            },
            {
              name: 'Ryco A1545 High Flow Engine Air Filter',
              quantity: 1,
              unit: 'pcs',
              unitPrice: 38,
              total: 38,
            },
          ],
        },
        laborItems: {
          create: [
            {
              description: 'Suspension & Chassis Bushing Diagnostics',
              hours: 1.0,
              rate: hourlyRate,
              total: 120,
              pricingType: 'hourly',
            },
            {
              description: 'Strut Mount Replacement & Wheel Alignment',
              hours: 1.0,
              rate: hourlyRate,
              total: 120,
              pricingType: 'hourly',
            },
          ],
        },
      },
    })

    // WO 4: Completed, Issued & Unpaid (VW Golf)
    const wo4Labor = 1.0 * hourlyRate // 120
    const wo4Parts = 38 // 38
    const wo4Subtotal = wo4Labor + wo4Parts // 158
    const wo4Tax = Math.round(wo4Subtotal * 0.1 * 100) / 100 // 15.8
    const wo4Total = wo4Subtotal + wo4Tax // 173.8
    const wo4 = await tx.serviceRecord.create({
      data: {
        title: label('Annual Pink Slip Inspection & Wiper Blade Renewal'),
        type: 'maintenance',
        status: 'completed',
        mileage: 91200,
        serviceDate: daysAgo(4),
        invoiceDate: daysAgo(4),
        invoiceNumber: `${invoicePrefix}1002`,
        subtotal: wo4Subtotal,
        taxRate: 10,
        taxAmount: wo4Tax,
        totalAmount: wo4Total,
        cost: 65,
        manuallyPaid: false,
        vehicleId: vGolf.id,
        technicianId: tech3.id,
        workBayId: bay3.id,
        organizationId,
        partItems: {
          create: [
            {
              name: 'Bosch Aerotwin 24"/18" Wiper Blade Pair',
              quantity: 1,
              unit: 'set',
              unitPrice: 38,
              total: 38,
            },
          ],
        },
        laborItems: {
          create: [
            {
              description: 'NSW Safety Check eSafety Pink Slip Inspection',
              hours: 0.5,
              rate: hourlyRate,
              total: 60,
              pricingType: 'hourly',
            },
            {
              description: 'Front & Rear Wiper Mechanism Alignment',
              hours: 0.5,
              rate: hourlyRate,
              total: 60,
              pricingType: 'hourly',
            },
          ],
        },
      },
    })

    // Invoice 2: Unpaid (Due in 10 days)
    const inv2 = await tx.invoice.create({
      data: {
        invoiceNumber: `${invoicePrefix}1002`,
        status: 'issued',
        subtotal: wo4Subtotal,
        taxRate: 10,
        taxAmount: wo4Tax,
        totalAmount: wo4Total,
        invoiceDate: daysAgo(4),
        invoiceDueDate: daysAhead(10),
        manuallyPaid: false,
        serviceRecordId: wo4.id,
        customerId: cChloe.id,
        organizationId,
      },
    })

    // WO 5: Completed, Issued & Overdue (Hyundai i30)
    const wo5Labor = 1.5 * hourlyRate // 180
    const wo5Parts = 42 + 26 // 68
    const wo5Subtotal = wo5Labor + wo5Parts // 248
    const wo5Tax = Math.round(wo5Subtotal * 0.1 * 100) / 100 // 24.8
    const wo5Total = wo5Subtotal + wo5Tax // 272.8
    const wo5 = await tx.serviceRecord.create({
      data: {
        title: label('Air Conditioning Antibacterial Service & Brake Fluid Flush'),
        type: 'repair',
        status: 'completed',
        mileage: 54800,
        serviceDate: daysAgo(16),
        invoiceDate: daysAgo(16),
        invoiceNumber: `${invoicePrefix}1003`,
        subtotal: wo5Subtotal,
        taxRate: 10,
        taxAmount: wo5Tax,
        totalAmount: wo5Total,
        cost: 90,
        manuallyPaid: false,
        vehicleId: vi30.id,
        technicianId: tech2.id,
        organizationId,
        partItems: {
          create: [
            {
              name: 'Ryco RCA182M Antibacterial Cabin Air Filter',
              quantity: 1,
              unit: 'pcs',
              unitPrice: 42,
              total: 42,
            },
            {
              name: 'Bendix High Performance DOT 4 Brake Fluid 1L',
              quantity: 1,
              unit: 'bottle',
              unitPrice: 26,
              total: 26,
            },
          ],
        },
        laborItems: {
          create: [
            {
              description: 'R134a Air Conditioning Evacuate, Vacuum & Regas',
              hours: 1.0,
              rate: hourlyRate,
              total: 120,
              pricingType: 'hourly',
            },
            {
              description: 'Complete Hydraulic Brake Line Flush & Bleed',
              hours: 0.5,
              rate: hourlyRate,
              total: 60,
              pricingType: 'hourly',
            },
          ],
        },
      },
    })

    // Invoice 3: Overdue (Due 2 days ago)
    const inv3 = await tx.invoice.create({
      data: {
        invoiceNumber: `${invoicePrefix}1003`,
        status: 'issued',
        subtotal: wo5Subtotal,
        taxRate: 10,
        taxAmount: wo5Tax,
        totalAmount: wo5Total,
        invoiceDate: daysAgo(16),
        invoiceDueDate: daysAgo(2),
        manuallyPaid: false,
        serviceRecordId: wo5.id,
        customerId: cEmily.id,
        organizationId,
      },
    })

    // WO 6: Pending Booking Tomorrow on Calendar (Subaru Forester)
    const wo6Subtotal = 260
    const wo6Tax = 26
    const wo6Total = 286
    const tomorrowMorning = daysAhead(1)
    tomorrowMorning.setHours(9, 0, 0, 0)
    const wo6 = await tx.serviceRecord.create({
      data: {
        title: label('Pre-Purchase 120-Point Mechanical & Safety Assessment'),
        type: 'inspection',
        status: 'pending',
        serviceDate: tomorrowMorning,
        startDateTime: tomorrowMorning,
        subtotal: wo6Subtotal,
        taxRate: 10,
        taxAmount: wo6Tax,
        totalAmount: wo6Total,
        vehicleId: vForester.id,
        technicianId: tech1.id,
        workBayId: bay3.id,
        organizationId,
      },
    })

    // WO 7: Pending Booking in 3 Days (Isuzu D-Max)
    const wo7Subtotal = 850
    const wo7Tax = 85
    const wo7Total = 935
    const inThreeDays = daysAhead(3)
    inThreeDays.setHours(10, 30, 0, 0)
    const wo7 = await tx.serviceRecord.create({
      data: {
        title: label('100,000km Heavy Maintenance & Water Pump Inspection'),
        type: 'maintenance',
        status: 'pending',
        serviceDate: inThreeDays,
        startDateTime: inThreeDays,
        subtotal: wo7Subtotal,
        taxRate: 10,
        taxAmount: wo7Tax,
        totalAmount: wo7Total,
        vehicleId: vDMax.id,
        technicianId: tech2.id,
        organizationId,
      },
    })

    // ── 9. Quotes ───────────────────────────────────────────────────────
    // Quote 1: Approved (Ford Ranger)
    const q1Subtotal = 1450
    const q1Tax = 145
    const q1Total = 1595
    const q1 = await tx.quote.create({
      data: {
        quoteNumber: 'QT-1001',
        title: label('Heavy Duty 4WD Clutch Kit & Solid Flywheel Conversion'),
        status: 'approved',
        validUntil: daysAhead(21),
        subtotal: q1Subtotal,
        taxRate: 10,
        taxAmount: q1Tax,
        totalAmount: q1Total,
        customerId: cLachlan.id,
        vehicleId: vRanger.id,
        userId,
        organizationId,
        partItems: {
          create: [
            {
              name: 'Exedy Heavy Duty 4WD Clutch Assembly',
              quantity: 1,
              unit: 'kit',
              unitPrice: 850,
              total: 850,
            },
          ],
        },
        laborItems: {
          create: [
            {
              description: 'Transmission Removal, Flywheel Machining & Clutch Install',
              hours: 5.0,
              rate: hourlyRate,
              total: 600,
              pricingType: 'hourly',
            },
          ],
        },
      },
    })

    // Quote 2: Sent (Toyota RAV4)
    const q2Subtotal = 480
    const q2Tax = 48
    const q2Total = 528
    const q2 = await tx.quote.create({
      data: {
        quoteNumber: 'QT-1002',
        title: label('Hybrid Cooling System Inverter Flush & Ceramic Brake Upgrade'),
        status: 'sent',
        validUntil: daysAhead(14),
        subtotal: q2Subtotal,
        taxRate: 10,
        taxAmount: q2Tax,
        totalAmount: q2Total,
        customerId: cJessica.id,
        vehicleId: vRAV4.id,
        userId,
        organizationId,
        partItems: {
          create: [
            {
              name: 'Castrol Radicool Premix Long Life Coolant 5L',
              quantity: 2,
              unit: 'bottle',
              unitPrice: 52,
              total: 104,
            },
            {
              name: 'Bendix Ultra Premium Ceramic Brake Pads',
              quantity: 1,
              unit: 'set',
              unitPrice: 110,
              total: 110,
            },
          ],
        },
        laborItems: {
          create: [
            {
              description: 'Inverter Coolant Purge & Brake Pad Fitting',
              hours: 2.2,
              rate: hourlyRate,
              total: 266,
              pricingType: 'hourly',
            },
          ],
        },
      },
    })

    // Quote 3: Draft (Isuzu D-Max)
    const q3Subtotal = 1200
    const q3Tax = 120
    const q3Total = 1320
    const q3 = await tx.quote.create({
      data: {
        quoteNumber: 'QT-1003',
        title: label('Dual Battery System & 12V Anderson Plug Trade Setup'),
        status: 'draft',
        validUntil: daysAhead(30),
        subtotal: q3Subtotal,
        taxRate: 10,
        taxAmount: q3Tax,
        totalAmount: q3Total,
        customerId: cMetro.id,
        vehicleId: vDMax.id,
        userId,
        organizationId,
        partItems: {
          create: [
            {
              name: 'Century Ultra Hi-Performance 12V Battery 680CCA',
              quantity: 1,
              unit: 'pcs',
              unitPrice: 215,
              total: 215,
            },
          ],
        },
        laborItems: {
          create: [
            {
              description: 'Custom Heavy Gauge Tray Cabling & VSR Installation',
              hours: 4.0,
              rate: hourlyRate,
              total: 480,
              pricingType: 'hourly',
            },
          ],
        },
      },
    })

    // ── 10. Digital Vehicle Inspections (DVI) ───────────────────────────
    // Inspection 1: Completed on Toyota Hilux
    const insp1 = await tx.inspection.create({
      data: {
        status: 'completed',
        mileage: 68400,
        severityScale: template.severityScale,
        country: template.country,
        vehicleId: vHilux.id,
        templateId: template.id,
        technicianId: tech1.id,
        organizationId,
      },
    })

    const insp1Items = template.sections.flatMap((section, sIdx) =>
      section.items.map((item, itemIdx) => {
        let condition = 'pass'
        let notes: string | null = null
        if (itemIdx === 2) {
          condition = 'pass'
          notes = 'Brake pads measured at 8.5mm front / 7.0mm rear. Good working order.'
        } else if (itemIdx === 3) {
          condition = 'pass'
          notes = 'Tyre tread depth measured at 6.5mm across all 4 tyres. Even wear.'
        }
        return {
          name: item.name,
          section: section.name,
          sectionCode: section.code,
          description: item.description,
          code: item.code,
          sortOrder: sIdx * 1000 + item.sortOrder,
          inputType: item.inputType,
          unit: item.unit,
          minValue: item.minValue,
          maxValue: item.maxValue,
          choices: item.choices,
          required: item.required,
          photoRequired: item.photoRequired,
          defaultSeverity: item.defaultSeverity,
          defectSuggestions: item.defectSuggestions,
          condition,
          notes,
          inspectionId: insp1.id,
        }
      })
    )
    if (insp1Items.length > 0) {
      await tx.inspectionItem.createMany({ data: insp1Items })
    }

    // Inspection 2: In-Progress on Ford Ranger
    const insp2 = await tx.inspection.create({
      data: {
        status: 'in_progress',
        mileage: 42100,
        severityScale: template.severityScale,
        country: template.country,
        vehicleId: vRanger.id,
        templateId: template.id,
        technicianId: tech2.id,
        organizationId,
      },
    })

    let insp2Count = 0
    const insp2Items = template.sections.flatMap((section, sIdx) =>
      section.items.map((item) => {
        let condition = 'not_inspected'
        let notes: string | null = null
        if (item.inputType === 'condition' && insp2Count < 5) {
          insp2Count += 1
          if (insp2Count === 3) {
            condition = 'attention'
            notes = 'Front drive belt showing slight minor glaze. Monitor next service.'
          } else {
            condition = 'pass'
          }
        }
        return {
          name: item.name,
          section: section.name,
          sectionCode: section.code,
          description: item.description,
          code: item.code,
          sortOrder: sIdx * 1000 + item.sortOrder,
          inputType: item.inputType,
          unit: item.unit,
          minValue: item.minValue,
          maxValue: item.maxValue,
          choices: item.choices,
          required: item.required,
          photoRequired: item.photoRequired,
          defaultSeverity: item.defaultSeverity,
          defectSuggestions: item.defectSuggestions,
          condition,
          notes,
          inspectionId: insp2.id,
        }
      })
    )
    if (insp2Items.length > 0) {
      await tx.inspectionItem.createMany({ data: insp2Items })
    }

    // ── 11. Reminders (Calendar & CRM Follow-ups) ────────────────────────
    await tx.reminder.createMany({
      data: [
        {
          title: label('Logbook Service Due (6 Months / 10,000km)'),
          description: 'Scheduled logbook servicing reminder for Emily Watson (Hyundai i30)',
          dueDate: daysAhead(14),
          dueMileage: 60000,
          isCompleted: false,
          vehicleId: vi30.id,
          customerId: cEmily.id,
          organizationId,
        },
        {
          title: label('NSW Pink Slip eSafety Inspection Due'),
          description: 'Annual registration renewal inspection for Chloe Taylor (VW Golf)',
          dueDate: daysAhead(24),
          dueMileage: 95000,
          isCompleted: false,
          vehicleId: vGolf.id,
          customerId: cChloe.id,
          organizationId,
        },
      ],
    })

    return {
      customers: [cMetro.id, cLachlan.id, cEmily.id, cDavid.id, cChloe.id, cLiam.id, cJessica.id],
      vehicles: [
        vHilux.id,
        vRanger.id,
        vi30.id,
        vCX5.id,
        vGolf.id,
        vDMax.id,
        vForester.id,
        vRAV4.id,
      ],
      serviceRecords: [wo1.id, wo2.id, wo3.id, wo4.id, wo5.id, wo6.id, wo7.id],
      quotes: [q1.id, q2.id, q3.id],
      inspections: [insp1.id, insp2.id],
      invoices: [inv1.id, inv2.id, inv3.id],
      suppliers: [supProParts.id, supOzParts.id, supNational.id],
      inventoryParts: createdParts.map((p) => p.id),
      technicians: [tech1.id, tech2.id, tech3.id],
    }
  })
}
