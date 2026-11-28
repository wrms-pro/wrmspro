import 'dotenv/config'
import { randomBytes, scryptSync } from 'node:crypto'
import { db as prisma } from '../src/lib/db'

export const DEMO_USER_ID = 'IqcAL6GKoedJNO8Xi6UJkCM5YZqgS9uU'
export const DEMO_ORG_ID = 'cmmh0vczm0000oiyan37vuyqf'
export const DEMO_USER_EMAIL = process.env.DEMO_USER_EMAIL || 'demo@wrmspro.com'
export const DEMO_USER_PASSWORD = process.env.DEMO_USER_PASSWORD || 'demo'
export const DEMO_ORG_NAME = 'AutoHauz Workshop'

function hashPassword(password: string): string {
  const N = 16384, r = 16, p = 1, dkLen = 64
  const maxmem = 128 * N * r * 2
  const salt = randomBytes(16).toString('hex')
  const key = scryptSync(password.normalize('NFKC'), salt, dkLen, { N, r, p, maxmem })
  return `${salt}:${key.toString('hex')}`
}

export async function seedDemoAccount() {
  console.log(`\n==================================================`)
  console.log(`Seeding Demo Account: ${DEMO_ORG_NAME} (${DEMO_USER_EMAIL})`)
  console.log(`==================================================\n`)

  // 1. Ensure User
  let user = await prisma.user.findFirst({
    where: { OR: [{ id: DEMO_USER_ID }, { email: DEMO_USER_EMAIL }] },
  })

  if (!user) {
    user = await prisma.user.create({
      data: {
        id: DEMO_USER_ID,
        name: 'AutoHauz Admin',
        email: DEMO_USER_EMAIL,
        emailVerified: true,
        image: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&q=80',
        isSuperAdmin: false,
      },
    })
  }

  // Ensure Credential Account
  const account = await prisma.account.findFirst({
    where: { userId: user.id, providerId: 'credential' },
  })
  if (!account) {
    await prisma.account.create({
      data: {
        id: `demo-account-${user.id}`,
        userId: user.id,
        accountId: user.id,
        providerId: 'credential',
        password: hashPassword(DEMO_USER_PASSWORD),
      },
    })
  }

  // 2. Ensure Organization
  let org = await prisma.organization.findUnique({ where: { id: DEMO_ORG_ID } })
  if (!org) {
    org = await prisma.organization.create({
      data: {
        id: DEMO_ORG_ID,
        name: DEMO_ORG_NAME,
        portalSlug: 'autohauz',
      },
    })
  } else if (org.name !== DEMO_ORG_NAME) {
    await prisma.organization.update({
      where: { id: DEMO_ORG_ID },
      data: { name: DEMO_ORG_NAME, portalSlug: 'autohauz' },
    })
  }

  // Ensure Organization Membership
  const member = await prisma.organizationMember.findUnique({
    where: { userId_organizationId: { userId: user.id, organizationId: DEMO_ORG_ID } },
  })
  if (!member) {
    await prisma.organizationMember.create({
      data: {
        userId: user.id,
        organizationId: DEMO_ORG_ID,
        role: 'owner',
      },
    })
  }

  // 3. Configure Australian Workshop Settings
  console.log('Configuring Australian workshop settings...')
  const openingHoursValue = JSON.stringify([
    { open: false, start: '07:00', end: '17:00' }, // Sun
    { open: true, start: '07:00', end: '17:00' },  // Mon
    { open: true, start: '07:00', end: '17:00' },  // Tue
    { open: true, start: '07:00', end: '17:00' },  // Wed
    { open: true, start: '07:00', end: '17:00' },  // Thu
    { open: true, start: '07:00', end: '17:00' },  // Fri
    { open: false, start: '07:00', end: '17:00' }, // Sat
  ])

  const settingsToUpsert: Record<string, string> = {
    'workshop.name': DEMO_ORG_NAME,
    'workshop.address': '42 Botany Road, Alexandria NSW 2015, Australia',
    'workshop.phone': '+61 2 9123 4567',
    'workshop.email': 'service@autohauz.com.au',
    'workshop.timezone': 'Australia/Sydney',
    'workshop.currencyCode': 'AUD',
    'workshop.currencySymbol': 'AU$',
    'workshop.currencyFormat': '$#',
    'workshop.dateFormat': 'DD/MM/YYYY',
    'workshop.timeFormat': '12',
    'workshop.unitSystem': 'metric',
    'workshop.taxEnabled': 'true',
    'workshop.defaultTaxRate': '10',
    'workshop.taxInclusive': 'true',
    'workshop.taxLabel': 'GST',
    'workshop.taxComponents': JSON.stringify([{ name: 'GST', rate: 10, isDefault: true }]),
    'workshop.openingHours': openingHoursValue,
    'workshop.defaultLaborRate': '140',
    'portal.enabled': 'true',
    'portal.description': 'Welcome to AutoHauz Workshop Customer Portal. View service history, track repair progress, and manage stored tyres.',
    'tireHotel.enabled': 'true',
    'tireHotel.defaultCapacity': '200',
    'tireHotel.capacityWarnPercent': '85',
    'app.theme': 'graphite',
  }

  for (const [key, value] of Object.entries(settingsToUpsert)) {
    await prisma.appSetting.upsert({
      where: { organizationId_key: { organizationId: DEMO_ORG_ID, key } },
      update: { value },
      create: {
        organizationId: DEMO_ORG_ID,
        key,
        value,
        userId: user.id,
      },
    })
  }

  // 4. Work Bays & Technicians
  console.log('Seeding Work Bays and Technicians...')
  await prisma.workBay.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  const bay1 = await prisma.workBay.create({
    data: { name: 'Bay 1 - 4-Post Hoist & Alignment', sortOrder: 0, organizationId: DEMO_ORG_ID },
  })
  const bay2 = await prisma.workBay.create({
    data: { name: 'Bay 2 - 2-Post Service Lift', sortOrder: 1, organizationId: DEMO_ORG_ID },
  })
  const bay3 = await prisma.workBay.create({
    data: { name: 'Bay 3 - Diagnostic & EV Bay', sortOrder: 2, organizationId: DEMO_ORG_ID },
  })

  await prisma.technician.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  const tech1 = await prisma.technician.create({
    data: {
      name: 'Dave Miller',
      email: 'dave@autohauz.com.au',
      phone: '+61 411 222 333',
      color: '#2563eb',
      organizationId: DEMO_ORG_ID,
    },
  })
  const tech2 = await prisma.technician.create({
    data: {
      name: 'Chris Evans',
      email: 'chris@autohauz.com.au',
      phone: '+61 422 333 444',
      color: '#16a34a',
      organizationId: DEMO_ORG_ID,
    },
  })
  const tech3 = await prisma.technician.create({
    data: {
      name: 'Sarah Jenkins',
      email: 'sarah.j@autohauz.com.au',
      phone: '+61 433 444 555',
      color: '#9333ea',
      organizationId: DEMO_ORG_ID,
    },
  })

  // 5. Australian Customers
  console.log('Seeding Australian Customers...')
  // Cleanup dependent records
  await prisma.smsMessage.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.reminder.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.payment.deleteMany({ where: { invoice: { organizationId: DEMO_ORG_ID } } })
  await prisma.invoice.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.serviceLabor.deleteMany({ where: { serviceRecord: { organizationId: DEMO_ORG_ID } } })
  await prisma.servicePart.deleteMany({ where: { serviceRecord: { organizationId: DEMO_ORG_ID } } })
  await prisma.inspectionItem.deleteMany({ where: { inspection: { organizationId: DEMO_ORG_ID } } })
  await prisma.inspection.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.inspectionTemplate.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.tireSet.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.tireLocation.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.tireWarehouse.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.serviceRecord.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.vehicle.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.customer.deleteMany({ where: { organizationId: DEMO_ORG_ID } })

  const australianCustomersData = [
    {
      name: 'Liam Murphy',
      email: 'liam.murphy@sydneyauto.com.au',
      phone: '+61 412 345 678',
      address: '42 George St, Sydney NSW 2000',
      company: 'Murphy Electrical Services',
    },
    {
      name: 'Chloe Campbell',
      email: 'chloe.campbell@melbmail.com.au',
      phone: '+61 423 456 789',
      address: '15 Collins St, Melbourne VIC 3000',
    },
    {
      name: 'Jack Taylor',
      email: 'jack.taylor@outbacktransport.com.au',
      phone: '+61 434 567 890',
      address: '88 Queen St, Brisbane QLD 4000',
      company: 'Outback Logistics Pty Ltd',
    },
    {
      name: 'Olivia Davies',
      email: 'olivia.davies@perthdrive.com.au',
      phone: '+61 445 678 901',
      address: '12 St Georges Tce, Perth WA 6000',
    },
    {
      name: 'Thomas Kelly',
      email: 'thomas.kelly@adelaidefleet.com.au',
      phone: '+61 456 789 012',
      address: '74 King William St, Adelaide SA 5000',
    },
    {
      name: 'Sophie Wilson',
      email: 'sophie.w@canberramail.com.au',
      phone: '+61 467 890 123',
      address: '20 Northbourne Ave, Canberra ACT 2601',
    },
  ]

  const customers = []
  for (let i = 0; i < australianCustomersData.length; i++) {
    const c = await prisma.customer.create({
      data: {
        ...australianCustomersData[i],
        customerNumber: `CUST-${1001 + i}`,
        organizationId: DEMO_ORG_ID,
        userId: user.id,
      },
    })
    customers.push(c)
  }
  console.log(`  Created ${customers.length} Australian customers`);

  // 6. Australian Vehicles
  console.log('Seeding Australian Vehicles...')
  const vehiclesData = [
    {
      make: 'Holden',
      model: 'Commodore VF II SS-V Redline',
      year: 2017,
      licensePlate: 'NSW-VF88SS',
      vin: '6G1EP5E30HL123456',
      color: 'Heron White',
      bodyType: 'Sedan',
      fuelType: 'gasoline',
      transmission: 'automatic',
      mileage: 64250,
      imageUrl: 'https://images.unsplash.com/photo-1617814076367-b759c7d7e738?w=800&q=80',
      customerId: customers[0].id,
    },
    {
      make: 'Ford',
      model: 'Ranger Wildtrak 2.0L Bi-Turbo',
      year: 2022,
      licensePlate: 'NSW-RNG4X4',
      vin: 'MNBUMFF50NW234567',
      color: 'Sedona Orange',
      bodyType: 'Ute',
      fuelType: 'diesel',
      transmission: 'automatic',
      mileage: 38100,
      imageUrl: 'https://images.unsplash.com/photo-1551830820-330a71b99659?w=800&q=80',
      customerId: customers[1].id,
    },
    {
      make: 'Toyota',
      model: 'Hilux SR5 2.8L Turbo Diesel',
      year: 2021,
      licensePlate: 'QLD-HLX777',
      vin: 'MR0BA3CD201345678',
      color: 'Eclipse Black',
      bodyType: 'Dual Cab Ute',
      fuelType: 'diesel',
      transmission: 'automatic',
      mileage: 72400,
      imageUrl: 'https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?w=800&q=80',
      customerId: customers[2].id,
    },
    {
      make: 'Mazda',
      model: 'CX-5 Akera 2.5T AWD',
      year: 2023,
      licensePlate: 'VIC-CX5999',
      vin: 'JM0KF4WLA00456789',
      color: 'Soul Red Crystal',
      bodyType: 'SUV',
      fuelType: 'gasoline',
      transmission: 'automatic',
      mileage: 21500,
      imageUrl: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?w=800&q=80',
      customerId: customers[3].id,
    },
    {
      make: 'Hyundai',
      model: 'i30 N Premium 2.0T',
      year: 2022,
      licensePlate: 'NSW-I30N01',
      vin: 'KMHHC51WBNU567890',
      color: 'Performance Blue',
      bodyType: 'Hatchback',
      fuelType: 'gasoline',
      transmission: 'manual',
      mileage: 29800,
      imageUrl: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=800&q=80',
      customerId: customers[4].id,
    },
    {
      make: 'Subaru',
      model: 'Outback 2.5i Touring',
      year: 2020,
      licensePlate: 'VIC-SUB444',
      vin: 'JF2BT9EC5LH678901',
      color: 'Autumn Green Metallic',
      bodyType: 'Wagon',
      fuelType: 'gasoline',
      transmission: 'automatic',
      mileage: 83200,
      imageUrl: 'https://images.unsplash.com/photo-1681680061152-d3fc0b999a8e?w=800&q=80',
      customerId: customers[5].id,
    },
  ]

  const vehicles = []
  for (const v of vehiclesData) {
    const veh = await prisma.vehicle.create({
      data: {
        ...v,
        organizationId: DEMO_ORG_ID,
        userId: user.id,
      },
    })
    vehicles.push(veh)
  }
  console.log(`  Created ${vehicles.length} Australian vehicles`);

  // 7. Work Orders (Service Records)
  console.log('Seeding Work Orders & Calendar Events...')
  const now = new Date()
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000)
  tomorrow.setHours(8, 30, 0, 0)
  const inTwoDays = new Date(now.getTime() + 48 * 60 * 60 * 1000)
  inTwoDays.setHours(10, 0, 0, 0)
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  yesterday.setHours(13, 0, 0, 0)

  // Work Order 1: Major Logbook Service (Completed, Paid)
  const wo1 = await prisma.serviceRecord.create({
    data: {
      title: 'Major 60,000 km Logbook Service & Fluid Flush',
      description: 'Comprehensive manufacturer logbook service. Replaced engine oil, filter, brake fluid, cabin pollen filter, spark plugs. Road test and safety inspection completed.',
      status: 'completed',
      type: 'maintenance',
      mileage: 64250,
      serviceDate: yesterday,
      startDateTime: yesterday,
      endDateTime: new Date(yesterday.getTime() + 3 * 60 * 60 * 1000),
      organizationId: DEMO_ORG_ID,
      vehicleId: vehicles[0].id,
      customerId: customers[0].id,
      technicianId: tech1.id,
      workBayId: bay1.id,
      subtotal: 580.00,
      taxRate: 10,
      taxAmount: 58.00,
      totalAmount: 638.00,
      cost: 210.00,
      invoiceNumber: 'INV-AU-1001',
      invoiceDate: yesterday,
      laborItems: {
        create: [
          { description: 'Logbook service inspection and fluid exchange', hours: 2.5, rate: 140, total: 350.00 },
          { description: 'Comprehensive electronic scan & system reset', hours: 0.5, rate: 140, total: 70.00 },
        ],
      },
      partItems: {
        create: [
          { name: 'Penrite HPR 5 5W-40 Full Synthetic Oil (7.5L)', quantity: 1, unitPrice: 85.00, total: 85.00 },
          { name: 'Ryco Premium Oil Filter Z160', quantity: 1, unitPrice: 25.00, total: 25.00 },
          { name: 'NGK Iridium Spark Plugs (Set of 8)', quantity: 1, unitPrice: 120.00, total: 120.00 },
          { name: 'Castrol DOT 4 Brake Fluid (1L)', quantity: 1, unitPrice: 30.00, total: 30.00 },
        ],
      },
    },
  })

  // Create Invoice and Payment for WO1
  const inv1 = await prisma.invoice.create({
    data: {
      organizationId: DEMO_ORG_ID,
      serviceRecordId: wo1.id,
      number: 'INV-AU-1001',
      subtotal: 580.00,
      taxTotal: 58.00,
      total: 638.00,
      amountDue: 0.00,
      status: 'paid',
      issuedAt: yesterday,
      dueDate: new Date(yesterday.getTime() + 14 * 24 * 60 * 60 * 1000),
    },
  })
  await prisma.payment.create({
    data: {
      invoiceId: inv1.id,
      amount: 638.00,
      method: 'credit_card',
      reference: 'EFTPOS_TX_892341',
      date: yesterday,
    },
  })

  // Work Order 2: Front Brake Pad & Rotor Replacement (In Progress)
  const wo2 = await prisma.serviceRecord.create({
    data: {
      title: 'Front Brake Pad & Slotted Rotor Replacement',
      description: 'Customer reported brake pulsation at highway speeds. Inspect rotors, replace worn pads, flush calipers and bleed lines.',
      status: 'in_progress',
      type: 'repair',
      mileage: 38100,
      serviceDate: now,
      startDateTime: now,
      endDateTime: new Date(now.getTime() + 2 * 60 * 60 * 1000),
      organizationId: DEMO_ORG_ID,
      vehicleId: vehicles[1].id,
      customerId: customers[1].id,
      technicianId: tech2.id,
      workBayId: bay2.id,
      subtotal: 490.00,
      taxRate: 10,
      taxAmount: 49.00,
      totalAmount: 539.00,
      cost: 180.00,
      invoiceNumber: 'INV-AU-1002',
      invoiceDate: now,
      laborItems: {
        create: [
          { description: 'R&R Front brake pads & rotors, caliper slide service', hours: 2.0, rate: 140, total: 280.00 },
        ],
      },
      partItems: {
        create: [
          { name: 'Bendix Heavy Duty 4WD Front Brake Pads (Set)', quantity: 1, unitPrice: 110.00, total: 110.00 },
          { name: 'RDA Dimpled & Slotted Front Brake Rotors (Pair)', quantity: 1, unitPrice: 200.00, total: 200.00 },
        ],
      },
    },
  })

  // Work Order 3: Diagnostic Scan & Coil Replacement (Tomorrow - Upcoming Appointment)
  const wo3 = await prisma.serviceRecord.create({
    data: {
      title: 'OBD-II Diagnostic Scan & Ignition System Check',
      description: 'Check engine light flashing on acceleration. Investigate cylinder misfire fault P0300 and test ignition coils.',
      status: 'pending',
      type: 'diagnostic',
      mileage: 21500,
      serviceDate: tomorrow,
      startDateTime: tomorrow,
      endDateTime: new Date(tomorrow.getTime() + 2 * 60 * 60 * 1000),
      organizationId: DEMO_ORG_ID,
      vehicleId: vehicles[3].id,
      customerId: customers[3].id,
      technicianId: tech3.id,
      workBayId: bay3.id,
      subtotal: 210.00,
      taxRate: 10,
      taxAmount: 21.00,
      totalAmount: 231.00,
      cost: 60.00,
      laborItems: {
        create: [
          { description: 'Advanced diagnostic scanner hookup & live sensor data test', hours: 1.5, rate: 140, total: 210.00 },
        ],
      },
    },
  })

  // Work Order 4: Scheduled Logbook Service (In Two Days - Calendar Appointment)
  await prisma.serviceRecord.create({
    data: {
      title: '30,000 km Scheduled Service & Wheel Alignment',
      description: 'Scheduled manufacturer logbook service, 4-wheel computerized alignment, tyre pressure balance.',
      status: 'pending',
      type: 'maintenance',
      mileage: 29800,
      serviceDate: inTwoDays,
      startDateTime: inTwoDays,
      endDateTime: new Date(inTwoDays.getTime() + 3 * 60 * 60 * 1000),
      organizationId: DEMO_ORG_ID,
      vehicleId: vehicles[4].id,
      customerId: customers[4].id,
      technicianId: tech1.id,
      workBayId: bay1.id,
      subtotal: 390.00,
      taxRate: 10,
      taxAmount: 39.00,
      totalAmount: 429.00,
      cost: 110.00,
      laborItems: {
        create: [
          { description: '30,000 km Logbook service & multi-point check', hours: 2.0, rate: 140, total: 280.00 },
          { description: '4-Wheel computerized thrust alignment', hours: 1.0, rate: 110, total: 110.00 },
        ],
      },
      partItems: {
        create: [
          { name: 'Motul 8100 X-cess Gen2 5W-40 Synthetic Oil (5L)', quantity: 1, unitPrice: 75.00, total: 75.00 },
          { name: 'Genuine OEM Oil Filter & Crush Washer', quantity: 1, unitPrice: 25.00, total: 25.00 },
        ],
      },
    },
  })
  console.log('  Created 4 Australian work orders & calendar appointments');

  // 8. Vehicle Inspections with Photos
  console.log('Seeding Vehicle Inspections with Photos...')
  const inspectionTemplate = await prisma.inspectionTemplate.create({
    data: {
      name: '75-Point Comprehensive Safety & Roadworthy Inspection',
      description: 'Complete Australian workshop safety inspection report covering engine bay, underbody, brakes, tyres, and electrics.',
      organizationId: DEMO_ORG_ID,
      sections: {
        create: [
          {
            name: 'Brakes & Suspension',
            sortOrder: 0,
            items: {
              create: [
                { name: 'Front Brake Pads & Rotors', inputType: 'measurement', sortOrder: 0 },
                { name: 'Rear Brake Pads & Rotors', inputType: 'measurement', sortOrder: 1 },
                { name: 'Suspension Bushings & Ball Joints', inputType: 'status', sortOrder: 2 },
              ],
            },
          },
          {
            name: 'Tyres & Wheels',
            sortOrder: 1,
            items: {
              create: [
                { name: 'Tyre Tread Depth (All 4)', inputType: 'measurement', sortOrder: 0 },
                { name: 'Wheel Rim Condition & Alignment', inputType: 'status', sortOrder: 1 },
              ],
            },
          },
          {
            name: 'Engine Bay & Fluids',
            sortOrder: 2,
            items: {
              create: [
                { name: 'Engine Oil Level & Clarity', inputType: 'status', sortOrder: 0 },
                { name: 'Coolant & Battery State of Health', inputType: 'status', sortOrder: 1 },
              ],
            },
          },
        ],
      },
    },
    include: { sections: { include: { items: true } } },
  })

  // Inspection for Ford Ranger (linked to WO2)
  await prisma.inspection.create({
    data: {
      organizationId: DEMO_ORG_ID,
      vehicleId: vehicles[1].id,
      templateId: inspectionTemplate.id,
      technicianId: tech2.id,
      workBayId: bay2.id,
      status: 'completed',
      mileage: 38100,
      inspectorName: 'Chris Evans',
      completedAt: now,
      serviceRecords: { connect: { id: wo2.id } },
      items: {
        create: [
          {
            name: 'Front Brake Pads & Rotors',
            section: 'Brakes & Suspension',
            condition: 'warning',
            notes: 'Front brake pads measured at 3mm. Rotors show heavy lip and heat glazing.',
            imageUrls: ['https://images.unsplash.com/photo-1600705722908-bab1e61c0b4d?w=800&q=80'],
            sortOrder: 0,
          },
          {
            name: 'Rear Brake Pads & Rotors',
            section: 'Brakes & Suspension',
            condition: 'passed',
            notes: 'Rear pads measured at 7mm, rotors in healthy condition.',
            sortOrder: 1,
          },
          {
            name: 'Tyre Tread Depth (All 4)',
            section: 'Tyres & Wheels',
            condition: 'passed',
            notes: 'All 4 Bridgestone tyres measured at 6.5mm evenly across tread.',
            imageUrls: ['https://images.unsplash.com/photo-1578844251758-2f71da64c96f?w=800&q=80'],
            sortOrder: 2,
          },
          {
            name: 'Engine Oil Level & Clarity',
            section: 'Engine Bay & Fluids',
            condition: 'passed',
            notes: 'Oil level at upper mark, clean diesel spec.',
            sortOrder: 3,
          },
        ],
      },
    },
  })
  console.log('  Created 1 Digital Inspection Template & completed Inspection with photo attachments');

  // 9. Reminders
  console.log('Seeding Service Reminders...')
  const inOneMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
  const inTwoMonths = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000)

  await prisma.reminder.createMany({
    data: [
      {
        organizationId: DEMO_ORG_ID,
        vehicleId: vehicles[0].id,
        customerId: customers[0].id,
        title: 'NSW Pink Slip / Annual eSafety Inspection Due',
        description: 'Annual safety inspection check required for NSW vehicle registration renewal.',
        dueDate: inOneMonth,
        isCompleted: false,
        notifyInApp: true,
        notifyEmail: true,
      },
      {
        organizationId: DEMO_ORG_ID,
        vehicleId: vehicles[2].id,
        customerId: customers[2].id,
        title: 'Toyota Hilux 80,000 km Major Fuel System Service',
        description: 'Replace secondary fuel filter and inspect common rail pressure sensors.',
        dueDate: inTwoMonths,
        dueMileage: 80000,
        isCompleted: false,
        notifyInApp: true,
        notifyEmail: false,
      },
      {
        organizationId: DEMO_ORG_ID,
        vehicleId: vehicles[5].id,
        customerId: customers[5].id,
        title: 'Brake Fluid 24-Month Moisture Flush Due',
        description: 'Hydraulic brake fluid boiling point inspection and full system bleed.',
        dueDate: inOneMonth,
        isCompleted: false,
        notifyInApp: true,
        notifyEmail: true,
      },
    ],
  })
  console.log('  Created 3 active Australian service reminders');

  // 10. Customer Message Threads (SMS)
  console.log('Seeding Customer Messaging Threads...')
  await prisma.smsMessage.createMany({
    data: [
      {
        organizationId: DEMO_ORG_ID,
        customerId: customers[0].id,
        direction: 'outbound',
        fromNumber: '+61 2 9123 4567',
        toNumber: customers[0].phone!,
        body: 'Hi Liam, your Holden Commodore VF SS is ready for collection at AutoHauz Alexandria! Total invoice AU$638.00 paid. Thanks for your business.',
        status: 'delivered',
        createdAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      },
      {
        organizationId: DEMO_ORG_ID,
        customerId: customers[0].id,
        direction: 'inbound',
        fromNumber: customers[0].phone!,
        toNumber: '+61 2 9123 4567',
        body: 'Awesome thanks Dave! I will pop in around 4:30pm to grab the keys.',
        status: 'received',
        createdAt: new Date(now.getTime() - 90 * 60 * 1000),
      },
      {
        organizationId: DEMO_ORG_ID,
        customerId: customers[1].id,
        direction: 'outbound',
        fromNumber: '+61 2 9123 4567',
        toNumber: customers[1].phone!,
        body: 'Hi Chloe, we have inspected your Ford Ranger. The front brake pads are down to 3mm. We have started replacing them and will have the ute ready by 3pm.',
        status: 'delivered',
        createdAt: new Date(now.getTime() - 30 * 60 * 1000),
      },
      {
        organizationId: DEMO_ORG_ID,
        customerId: customers[1].id,
        direction: 'inbound',
        fromNumber: customers[1].phone!,
        toNumber: '+61 2 9123 4567',
        body: 'Perfect, please go ahead. Appreciate the quick update!',
        status: 'received',
        createdAt: new Date(now.getTime() - 15 * 60 * 1000),
      },
    ],
  })
  console.log('  Created 4 SMS message interactions');

  // 11. Tyre Hotel
  console.log('Seeding Tyre Hotel Storage...')
  const warehouse = await prisma.tireWarehouse.create({
    data: {
      name: 'AutoHauz Sydney Tyre Storage Facility',
      address: 'Bay 4, 42 Botany Rd, Alexandria NSW 2015',
      organizationId: DEMO_ORG_ID,
    },
  })
  const loc1 = await prisma.tireLocation.create({
    data: { warehouseId: warehouse.id, aisle: 'A', rack: '1', shelf: 'Tier 1', organizationId: DEMO_ORG_ID },
  })
  const loc2 = await prisma.tireLocation.create({
    data: { warehouseId: warehouse.id, aisle: 'A', rack: '2', shelf: 'Tier 2', organizationId: DEMO_ORG_ID },
  })

  await prisma.tireSet.create({
    data: {
      organizationId: DEMO_ORG_ID,
      customerId: customers[0].id,
      vehicleId: vehicles[0].id,
      locationId: loc1.id,
      season: 'summer',
      brand: 'Michelin',
      model: 'Pilot Sport 4S',
      size: '245/40R19',
      treadDepth: '7.2mm',
      condition: 'good',
      status: 'stored',
      storedAt: new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000),
    },
  })
  await prisma.tireSet.create({
    data: {
      organizationId: DEMO_ORG_ID,
      customerId: customers[1].id,
      vehicleId: vehicles[1].id,
      locationId: loc2.id,
      season: 'winter',
      brand: 'BFGoodrich',
      model: 'All-Terrain T/A KO2',
      size: '265/65R18',
      treadDepth: '8.5mm',
      condition: 'good',
      status: 'stored',
      storedAt: new Date(now.getTime() - 75 * 24 * 60 * 60 * 1000),
    },
  })
  console.log('  Created 1 Tyre Warehouse, 2 Storage Locations, and 2 Stored Tyre Sets');

  console.log('\n==================================================')
  console.log('Australian Demo Account Seeding Complete!')
  console.log('==================================================\n')
}

// Allow direct execution
if (process.argv[1]?.endsWith('seed-demo.ts')) {
  seedDemoAccount()
    .catch((err) => {
      console.error('Seed error:', err)
      process.exit(1)
    })
    .finally(() => prisma.$disconnect())
}
