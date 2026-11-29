import 'dotenv/config'
import { randomBytes, scryptSync } from 'node:crypto'
import zlib from 'node:zlib'
import { db as prisma } from '../src/lib/db'
import { getStorage } from '../src/lib/storage'

export const DEMO_USER_ID = 'IqcAL6GKoedJNO8Xi6UJkCM5YZqgS9uU'
export const DEMO_ORG_ID = 'cmmh0vczm0000oiyan37vuyqf'
export const DEMO_USER_EMAIL = process.env.DEMO_USER_EMAIL || 'demo@wrmspro.com'
export const DEMO_USER_PASSWORD = process.env.DEMO_USER_PASSWORD || 'demo'
export const DEMO_ORG_NAME = 'Demo WRMS Pro Workshop'
export const DEMO_PORTAL_SLUG = 'wrms-pro'

function hashPassword(password: string): string {
  const N = 16384, r = 16, p = 1, dkLen = 64
  const maxmem = 128 * N * r * 2
  const salt = randomBytes(16).toString('hex')
  const key = scryptSync(password.normalize('NFKC'), salt, dkLen, { N, r, p, maxmem })
  return `${salt}:${key.toString('hex')}`
}

function createPngBuffer(width: number, height: number, drawFn: (x: number, y: number, w: number, h: number) => [number, number, number, number]): Buffer {
  function crc32(buf: Buffer) {
    let crc = -1
    for (let i = 0; i < buf.length; i++) {
      let byte = buf[i]
      for (let j = 0; j < 8; j++) {
        if ((crc ^ byte) & 1) crc = (crc >>> 1) ^ 0xedb88320
        else crc = crc >>> 1
        byte >>>= 1
      }
    }
    return (crc ^ -1) >>> 0
  }

  function makeChunk(type: string, data: Buffer) {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length, 0)
    const typeBuf = Buffer.from(type, 'ascii')
    const crcBuf = Buffer.alloc(4)
    const checksum = crc32(Buffer.concat([typeBuf, data]))
    crcBuf.writeUInt32BE(checksum, 0)
    return Buffer.concat([len, typeBuf, data, crcBuf])
  }

  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr.writeUInt8(8, 8)
  ihdr.writeUInt8(6, 9) // RGBA
  ihdr.writeUInt8(0, 10)
  ihdr.writeUInt8(0, 11)
  ihdr.writeUInt8(0, 12)

  const raw = Buffer.alloc(height * (1 + width * 4))
  let offset = 0
  for (let y = 0; y < height; y++) {
    raw[offset++] = 0
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = drawFn(x, y, width, height)
      raw[offset++] = r
      raw[offset++] = g
      raw[offset++] = b
      raw[offset++] = a
    }
  }

  const compressed = zlib.deflateSync(raw)
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ])
}

export async function seedDemoAccount() {
  console.log(`\n==================================================`)
  console.log(`Seeding Live Demo: ${DEMO_ORG_NAME} (${DEMO_USER_EMAIL})`)
  console.log(`==================================================\n`)

  // FAIL-CLOSED SAFETY CHECK: Ensure we ONLY ever mutate the dedicated demo tenant
  if (DEMO_ORG_ID !== 'cmmh0vczm0000oiyan37vuyqf') {
    throw new Error('FAIL-CLOSED SAFETY ABORT: DEMO_ORG_ID constant does not match the dedicated demo tenant!')
  }

  const existingOrg = await prisma.organization.findUnique({
    where: { id: DEMO_ORG_ID },
    select: { id: true, portalSlug: true, name: true },
  })
  if (existingOrg && existingOrg.portalSlug !== DEMO_PORTAL_SLUG && existingOrg.id !== 'cmmh0vczm0000oiyan37vuyqf') {
    throw new Error(`FAIL-CLOSED SAFETY ABORT: Organization ${DEMO_ORG_ID} is not verified as demo tenant!`)
  }

  // 1. Ensure User
  let user = await prisma.user.findFirst({
    where: { OR: [{ id: DEMO_USER_ID }, { email: DEMO_USER_EMAIL }] },
  })

  if (!user) {
    user = await prisma.user.create({
      data: {
        id: DEMO_USER_ID,
        name: 'WRMS Pro Demo Team',
        email: DEMO_USER_EMAIL,
        emailVerified: true,
        image: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&q=80',
        isSuperAdmin: false,
      },
    })
  } else {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        name: 'WRMS Pro Demo Team',
        image: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&q=80',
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
        portalSlug: DEMO_PORTAL_SLUG,
      },
    })
  } else if (org.name !== DEMO_ORG_NAME || org.portalSlug !== DEMO_PORTAL_SLUG) {
    await prisma.organization.update({
      where: { id: DEMO_ORG_ID },
      data: { name: DEMO_ORG_NAME, portalSlug: DEMO_PORTAL_SLUG },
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

  // 3. Store Demo Logo Asset into tenant storage
  console.log('Generating and uploading demo company logo...')
  const logoBytes = createPngBuffer(128, 128, (x, y, w, h) => {
    const cx = w / 2, cy = h / 2
    const dx = Math.abs(x - cx)
    const dy = Math.abs(y - cy)
    if (dx > 56 && dy > 56 && Math.hypot(dx - 56, dy - 56) > 8) return [0, 0, 0, 0]
    if (dx >= 59 || dy >= 59) return [245, 158, 11, 255] // amber-500
    const distCenter = Math.hypot(x - cx, y - cy)
    if (distCenter < 30 && distCenter > 24) return [245, 158, 11, 255]
    if (distCenter <= 24 && Math.abs(y - cy) < 14 && Math.abs(x - cx) < 16) return [245, 158, 11, 255]
    return [15, 23, 42, 255] // navy slate-900
  })

  const logoKey = { organizationId: DEMO_ORG_ID, category: 'logos', filename: 'wrms-pro-auto-care-logo.png' }
  try {
    await getStorage().put(logoKey, new Uint8Array(logoBytes), 'image/png')
  } catch (err) {
    console.warn('Storage put logo warning:', err)
  }

  const logoUrl = `/api/protected/files/${DEMO_ORG_ID}/logos/wrms-pro-auto-care-logo.png`

  // 4. Generate Demo Drawn Signature
  const signatureBytes = createPngBuffer(240, 80, (x, y, w, h) => {
    const yTarget = 40 + Math.sin(x / 15) * 12 + Math.cos(x / 8) * 8
    const dist = Math.abs(y - yTarget)
    if (dist < 2 && x > 20 && x < 220) {
      return [30, 58, 138, 255] // navy blue cursive stroke
    }
    return [0, 0, 0, 0]
  })
  const signatureDataUri = `data:image/png;base64,${signatureBytes.toString('base64')}`

  // Upsert MemberSignature
  await prisma.memberSignature.upsert({
    where: { organizationId_memberId: { organizationId: DEMO_ORG_ID, memberId: user.id } },
    update: { signatureData: signatureDataUri },
    create: { organizationId: DEMO_ORG_ID, memberId: user.id, signatureData: signatureDataUri },
  })

  // 5. Configure Australian Workshop Settings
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
    'workshop.slogan': 'Independent service and repair, every make',
    'workshop.address': 'Unit 3, 18 WRMS Way\nPyrmont NSW 2000\nAustralia',
    'workshop.phone': '+61 2 9555 0123',
    'workshop.email': 'service@wrmsproauto.example',
    'workshop.logo': logoUrl,
    'workshop.orgNumberLabel': 'ABN',
    'invoice.orgNumber': '51 824 753 556',
    'invoice.showOrgNumber': 'true',
    'invoice.paymentTerms': 'Payment strictly due within 14 days of invoice date. Bank transfer or EFTPOS.',
    'invoice.bankAccount': 'Commonwealth Bank of Australia | BSB: 062-000 | Acc: 1098 7654',
    'invoice.showBankAccount': 'true',
    'signature.data': signatureDataUri,
    'signature.image': signatureDataUri,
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
    'portal.description': 'Welcome to Demo WRMS Pro Workshop Customer Portal. View service history, track repair progress, approve quotes, and manage stored tyres.',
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

  // 6. Clean Dependent Records within demo tenant ONLY
  console.log('Cleaning existing demo data...')
  await prisma.smsMessage.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.reminder.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.payment.deleteMany({ where: { serviceRecord: { organizationId: DEMO_ORG_ID } } })
  await prisma.invoice.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.quotePart.deleteMany({ where: { quote: { organizationId: DEMO_ORG_ID } } })
  await prisma.quoteLabor.deleteMany({ where: { quote: { organizationId: DEMO_ORG_ID } } })
  await prisma.quote.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.serviceLabor.deleteMany({ where: { serviceRecord: { organizationId: DEMO_ORG_ID } } })
  await prisma.servicePart.deleteMany({ where: { serviceRecord: { organizationId: DEMO_ORG_ID } } })
  await prisma.inspectionItem.deleteMany({ where: { inspection: { organizationId: DEMO_ORG_ID } } })
  await prisma.inspection.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.inspectionTemplate.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.tireSet.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.tireLocation.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.tireWarehouse.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.serviceRecord.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.inventoryPart.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.supplier.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.vehicle.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.customer.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.technician.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.workBay.deleteMany({ where: { organizationId: DEMO_ORG_ID } })
  await prisma.blogPost.deleteMany({ where: { organizationId: DEMO_ORG_ID } })

  // 7. Work Bays & Technicians with Avatars
  console.log('Seeding Work Bays and Technicians...')
  const bay1 = await prisma.workBay.create({
    data: { name: 'Bay 1 - 4-Post Hoist & Wheel Alignment', sortOrder: 0, organizationId: DEMO_ORG_ID },
  })
  const bay2 = await prisma.workBay.create({
    data: { name: 'Bay 2 - 2-Post Service Lift', sortOrder: 1, organizationId: DEMO_ORG_ID },
  })
  const bay3 = await prisma.workBay.create({
    data: { name: 'Bay 3 - Diagnostic & EV Specialist Bay', sortOrder: 2, organizationId: DEMO_ORG_ID },
  })

  const tech1 = await prisma.technician.create({
    data: {
      name: 'Dave Miller',
      color: '#2563eb',
      organizationId: DEMO_ORG_ID,
    },
  })
  const tech2 = await prisma.technician.create({
    data: {
      name: 'Chris Evans',
      color: '#16a34a',
      organizationId: DEMO_ORG_ID,
    },
  })
  const tech3 = await prisma.technician.create({
    data: {
      name: 'Sarah Jenkins',
      color: '#9333ea',
      organizationId: DEMO_ORG_ID,
    },
  })

  // 8. Fictional Generic Australian Automotive Suppliers (No third-party brands)
  console.log('Seeding Fictional Australian Automotive Suppliers...')
  const supplierProParts = await prisma.supplier.create({
    data: {
      name: 'ProParts Auto Distribution',
      contactName: 'Mark Stevens',
      phone: '+61 2 9555 1122',
      email: 'alexandria.trade@proparts.example',
      website: 'https://proparts.example',
      address: '78 O\'Riordan St, Alexandria NSW 2015',
      notes: 'Trade account #PPA-88219. Twice-daily hot shot delivery.',
      organizationId: DEMO_ORG_ID,
    },
  })

  const supplierOzParts = await prisma.supplier.create({
    data: {
      name: 'OzParts Supply Co',
      contactName: 'Dave Harrison',
      phone: '+61 2 9555 3344',
      email: 'mascot@ozparts.example',
      website: 'https://ozparts.example',
      address: '14 Kent Rd, Mascot NSW 2020',
      notes: 'Brake components, filters and synthetic lubricants distributor.',
      organizationId: DEMO_ORG_ID,
    },
  })

  const supplierNationalAuto = await prisma.supplier.create({
    data: {
      name: 'National Auto Wholesale',
      contactName: 'Sarah Taylor',
      phone: '+61 2 9555 5566',
      email: 'distribution.sydney@nationalauto.example',
      website: 'https://nationalauto.example',
      address: '25 Roberts Rd, Chullora NSW 2190',
      notes: 'Primary 4WD suspension, clutch and heavy-duty drivetrain distributor.',
      organizationId: DEMO_ORG_ID,
    },
  })

  // 9. Inventory Parts with Images & Quantities
  console.log('Seeding Inventory Parts with Product Images...')
  const inventoryPartsData = [
    {
      partNumber: 'DB1940-HD',
      barcode: '931234500001',
      name: 'ProBrake 4WD Heavy Duty Front Brake Pads (Set)',
      description: 'Titanium friction coating for instant grip. Suitable for Hilux, Ranger, D-Max.',
      category: 'Brakes',
      quantity: 14,
      minQuantity: 4,
      unit: 'set',
      unitCost: 65.00,
      sellPrice: 110.00,
      location: 'Shelf B-02',
      imageUrl: 'https://images.unsplash.com/photo-1600705722908-bab1e61c0b4d?w=600&q=80',
      supplierId: supplierProParts.id,
    },
    {
      partNumber: 'RDA7932D',
      barcode: '931234500002',
      name: 'Apex Dimpled & Slotted Front Brake Rotors (Pair)',
      description: 'High carbon directional slotted brake rotors with heat dispersal coating.',
      category: 'Brakes',
      quantity: 8,
      minQuantity: 2,
      unit: 'pair',
      unitCost: 115.00,
      sellPrice: 200.00,
      location: 'Shelf B-04',
      imageUrl: 'https://images.unsplash.com/photo-1486006920555-c77dce18193b?w=600&q=80',
      supplierId: supplierProParts.id,
    },
    {
      partNumber: 'HPR05020',
      barcode: '931234500003',
      name: 'ProLube 5W-40 Full Synthetic Motor Oil (20L Drum)',
      description: 'Premium Full Synthetic 5W-40 formulated for severe Australian conditions.',
      category: 'Fluids',
      quantity: 12,
      minQuantity: 3,
      unit: 'drum',
      unitCost: 110.00,
      sellPrice: 185.00,
      location: 'Oil Bay Drum Rack',
      imageUrl: 'https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?w=600&q=80',
      supplierId: supplierOzParts.id,
    },
    {
      partNumber: 'Z160',
      barcode: '931234500004',
      name: 'MaxFilter Spin-On Oil Filter Z160',
      description: 'Teflon-coated bypass valve and synthetic blend filtration media.',
      category: 'Filters',
      quantity: 26,
      minQuantity: 8,
      unit: 'pcs',
      unitCost: 12.00,
      sellPrice: 25.00,
      location: 'Shelf F-01',
      imageUrl: 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?w=600&q=80',
      supplierId: supplierOzParts.id,
    },
    {
      partNumber: 'CAS-DOT4-1L',
      barcode: '931234500005',
      name: 'SynthBrake Performance DOT 4 Brake Fluid (1L)',
      description: 'High boiling point synthetic brake fluid for ABS and electronic stability control.',
      category: 'Fluids',
      quantity: 18,
      minQuantity: 5,
      unit: 'bottle',
      unitCost: 15.00,
      sellPrice: 30.00,
      location: 'Shelf F-03',
      imageUrl: 'https://images.unsplash.com/photo-1580273916550-e323be2ae537?w=600&q=80',
      supplierId: supplierOzParts.id,
    },
    {
      partNumber: 'ILZKR7A',
      barcode: '931234500006',
      name: 'Laser Iridium High-Performance Spark Plug (Set of 4)',
      description: 'Laser welded iridium center electrode with platinum tipped ground electrode.',
      category: 'Ignition',
      quantity: 32,
      minQuantity: 8,
      unit: 'set',
      unitCost: 55.00,
      sellPrice: 110.00,
      location: 'Shelf I-01',
      imageUrl: 'https://images.unsplash.com/photo-1596707323867-b50a0cae0e29?w=600&q=80',
      supplierId: supplierNationalAuto.id,
    },
    {
      partNumber: 'MOT-8100-5L',
      barcode: '931234500007',
      name: 'ProSynth Euro 5W-40 Synthetic Engine Oil (5L)',
      description: '100% Synthetic engine lubricant formulated for modern European and turbo engines.',
      category: 'Fluids',
      quantity: 15,
      minQuantity: 4,
      unit: 'bottle',
      unitCost: 48.00,
      sellPrice: 85.00,
      location: 'Shelf O-02',
      imageUrl: 'https://images.unsplash.com/photo-1508974239320-0a029497e820?w=600&q=80',
      supplierId: supplierNationalAuto.id,
    },
    {
      partNumber: 'A398S',
      barcode: '931234500008',
      name: 'AeroFlex Flat Wiper Blade Set 24"/19"',
      description: 'Aerodynamic beam blade with UV-treated natural rubber wiping edge.',
      category: 'Accessories',
      quantity: 16,
      minQuantity: 4,
      unit: 'set',
      unitCost: 22.00,
      sellPrice: 45.00,
      location: 'Shelf W-01',
      imageUrl: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?w=600&q=80',
      supplierId: supplierProParts.id,
    },
    {
      partNumber: '58MF',
      barcode: '931234500009',
      name: 'VoltMaster Ultra 12V 750CCA Heavy Duty Battery',
      description: 'Australian standard heavy duty sealed battery with 40-month trade warranty.',
      category: 'Electrical',
      quantity: 6,
      minQuantity: 2,
      unit: 'pcs',
      unitCost: 145.00,
      sellPrice: 265.00,
      location: 'Battery Stand B-01',
      imageUrl: 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?w=600&q=80',
      supplierId: supplierOzParts.id,
    },
    {
      partNumber: 'BS-D697-18',
      barcode: '931234500010',
      name: 'TerraGrip All-Terrain 4WD Tyre (265/65R18)',
      description: 'Heavy duty all-terrain light truck construction for Australian touring conditions.',
      category: 'Tyres',
      quantity: 8,
      minQuantity: 4,
      unit: 'pcs',
      unitCost: 220.00,
      sellPrice: 345.00,
      location: 'Tyre Hotel Bay 4',
      imageUrl: 'https://images.unsplash.com/photo-1578844251758-2f71da64c96f?w=600&q=80',
      supplierId: supplierNationalAuto.id,
    },
  ]

  for (const part of inventoryPartsData) {
    await prisma.inventoryPart.create({
      data: {
        ...part,
        organizationId: DEMO_ORG_ID,
        userId: user.id,
      },
    })
  }
  console.log(`  Created ${inventoryPartsData.length} stocked inventory parts with images`)

  // 10. Australian Customers
  console.log('Seeding Australian Customers...')
  const australianCustomersData = [
    {
      name: 'Liam Murphy',
      email: 'liam.murphy@sydneyauto.example',
      phone: '+61 412 345 678',
      address: '42 George St, Sydney NSW 2000',
      company: 'Murphy Electrical Services Pty Ltd',
    },
    {
      name: 'Chloe Campbell',
      email: 'chloe.campbell@melbmail.example',
      phone: '+61 423 456 789',
      address: '15 Collins St, Melbourne VIC 3000',
    },
    {
      name: 'Jack Taylor',
      email: 'jack.taylor@outbacktransport.example',
      phone: '+61 434 567 890',
      address: '88 Queen St, Brisbane QLD 4000',
      company: 'Outback Logistics Group',
    },
    {
      name: 'Olivia Davies',
      email: 'olivia.davies@perthdrive.example',
      phone: '+61 445 678 901',
      address: '12 St Georges Tce, Perth WA 6000',
    },
    {
      name: 'Thomas Kelly',
      email: 'thomas.kelly@adelaidefleet.example',
      phone: '+61 456 789 012',
      address: '74 King William St, Adelaide SA 5000',
    },
    {
      name: 'Sophie Wilson',
      email: 'sophie.w@canberramail.example',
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
  console.log(`  Created ${customers.length} Australian customers`)

  // 11. Australian Vehicles (including Workshop's Demo Fleet)
  console.log('Seeding Australian Vehicles with High-Resolution Photos...')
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
  console.log(`  Created ${vehicles.length} Australian vehicles`)

  // 12. Work Orders (Service Records) across ALL 4 stages
  console.log('Seeding Work Orders across all 4 stages (completed, in_progress, waiting_parts, pending)...')
  const now = new Date()
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  yesterday.setHours(13, 0, 0, 0)
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000)
  tomorrow.setHours(8, 30, 0, 0)
  const inTwoDays = new Date(now.getTime() + 48 * 60 * 60 * 1000)
  inTwoDays.setHours(10, 0, 0, 0)
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000)

  // Stage 1: COMPLETED - WO1 (Holden Commodore VF SS-V)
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
        ],
      },
      partItems: {
        create: [
          { name: 'ProLube 5W-40 Full Synthetic Oil (7.5L)', quantity: 1, unitPrice: 85.00, total: 85.00 },
          { name: 'MaxFilter Spin-On Oil Filter Z160', quantity: 1, unitPrice: 25.00, total: 25.00 },
          { name: 'Laser Iridium Spark Plugs (Set of 8)', quantity: 1, unitPrice: 120.00, total: 120.00 },
        ],
      },
    },
  })

  // Stage 2: IN_PROGRESS - WO2 (Ford Ranger Wildtrak)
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
          { name: 'ProBrake 4WD Heavy Duty Front Brake Pads (Set)', quantity: 1, unitPrice: 110.00, total: 110.00 },
          { name: 'Apex Dimpled & Slotted Front Brake Rotors (Pair)', quantity: 1, unitPrice: 100.00, total: 100.00 },
        ],
      },
    },
  })

  // Stage 3: WAITING_PARTS - WO3 (Toyota Hilux SR5)
  const wo3 = await prisma.serviceRecord.create({
    data: {
      title: 'Heavy Duty 2-Inch Suspension Lift & Steering Damper',
      description: 'Upgrade front struts and rear leaf springs. Fitting off-road heavy-duty dampers. Vehicle held awaiting courier delivery of heavy-duty greasable shackles.',
      status: 'waiting_parts',
      type: 'repair',
      mileage: 72400,
      serviceDate: now,
      startDateTime: now,
      endDateTime: new Date(now.getTime() + 4 * 60 * 60 * 1000),
      organizationId: DEMO_ORG_ID,
      vehicleId: vehicles[2].id,
      customerId: customers[2].id,
      technicianId: tech1.id,
      workBayId: bay1.id,
      subtotal: 2150.00,
      taxRate: 10,
      taxAmount: 215.00,
      totalAmount: 2365.00,
      cost: 1300.00,
      laborItems: {
        create: [
          { description: 'Complete 4WD suspension removal & replacement', hours: 5.0, rate: 140, total: 700.00 },
        ],
      },
      partItems: {
        create: [
          { name: 'Apex 50mm Lift Heavy Duty Struts (Pair)', quantity: 1, unitPrice: 850.00, total: 850.00 },
          { name: 'Heavy Duty Rear Leaf Springs & Bushing Kit', quantity: 1, unitPrice: 600.00, total: 600.00 },
        ],
      },
    },
  })

  // Stage 4: PENDING / UPCOMING - WO4 (Mazda CX-5 Akera)
  await prisma.serviceRecord.create({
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

  // Stage 5: PENDING / CALENDAR - WO5 (Hyundai i30 N)
  await prisma.serviceRecord.create({
    data: {
      title: '30,000 km Scheduled Service & 4-Wheel Alignment',
      description: 'Scheduled manufacturer logbook service, 4-wheel computerized thrust alignment, tyre pressure balance.',
      status: 'pending',
      type: 'maintenance',
      mileage: 29800,
      serviceDate: inTwoDays,
      startDateTime: inTwoDays,
      endDateTime: new Date(inTwoDays.getTime() + 3 * 60 * 60 * 1000),
      organizationId: DEMO_ORG_ID,
      vehicleId: vehicles[4].id,
      customerId: customers[4].id,
      technicianId: tech2.id,
      workBayId: bay2.id,
      subtotal: 490.00,
      taxRate: 10,
      taxAmount: 49.00,
      totalAmount: 539.00,
      cost: 110.00,
      laborItems: {
        create: [
          { description: '30,000 km Logbook service & multi-point check', hours: 2.0, rate: 140, total: 280.00 },
          { description: '4-Wheel computerized thrust alignment', hours: 1.0, rate: 110, total: 110.00 },
        ],
      },
      partItems: {
        create: [
          { name: 'ProSynth Euro 5W-40 Synthetic Engine Oil (5L)', quantity: 1, unitPrice: 75.00, total: 75.00 },
          { name: 'Genuine OEM Oil Filter & Crush Washer', quantity: 1, unitPrice: 25.00, total: 25.00 },
        ],
      },
    },
  })

  // Past Service Record for Overdue Invoice - WO6 (Subaru Outback)
  const wo6 = await prisma.serviceRecord.create({
    data: {
      title: '80,000 km Major AWD Service & Differential Fluids',
      description: 'Major AWD drivetrain service: front & rear differential fluids, CVT transmission drain & fill, spark plugs.',
      status: 'completed',
      type: 'maintenance',
      mileage: 83200,
      serviceDate: thirtyDaysAgo,
      startDateTime: thirtyDaysAgo,
      endDateTime: new Date(thirtyDaysAgo.getTime() + 4 * 60 * 60 * 1000),
      organizationId: DEMO_ORG_ID,
      vehicleId: vehicles[5].id,
      customerId: customers[5].id,
      technicianId: tech3.id,
      workBayId: bay3.id,
      subtotal: 800.00,
      taxRate: 10,
      taxAmount: 80.00,
      totalAmount: 880.00,
      cost: 320.00,
      invoiceNumber: 'INV-AU-1000',
      invoiceDate: thirtyDaysAgo,
      invoiceDueDate: fourteenDaysAgo,
      laborItems: {
        create: [
          { description: 'AWD Drivetrain fluid service & system health inspection', hours: 3.5, rate: 140, total: 490.00 },
        ],
      },
      partItems: {
        create: [
          { name: 'High-Performance 75W-90 Synthetic Diff Fluid (3L)', quantity: 1, unitPrice: 110.00, total: 110.00 },
          { name: 'Premium Synthetic CVT Fluid (4L)', quantity: 1, unitPrice: 200.00, total: 200.00 },
        ],
      },
    },
  })
  console.log('  Created 6 work orders representing all stages')

  // 13. Invoices (Paid, Unpaid, Overdue)
  console.log('Seeding Invoices across all statuses (Paid, Unpaid, Overdue)...')
  // 1. Paid Invoice
  const inv1 = await prisma.invoice.create({
    data: {
      organizationId: DEMO_ORG_ID,
      serviceRecordId: wo1.id,
      customerId: customers[0].id,
      invoiceNumber: 'INV-AU-1001',
      subtotal: 580.00,
      taxRate: 10,
      taxAmount: 58.00,
      totalAmount: 638.00,
      status: 'paid',
      invoiceDate: yesterday,
      invoiceDueDate: new Date(yesterday.getTime() + 14 * 24 * 60 * 60 * 1000),
    },
  })
  await prisma.payment.create({
    data: {
      invoiceId: inv1.id,
      serviceRecordId: wo1.id,
      amount: 638.00,
      method: 'credit_card',
      note: 'EFTPOS_TX_892341',
      date: yesterday,
    },
  })

  // 2. Unpaid Invoice (Issued today, due in 14 days)
  await prisma.invoice.create({
    data: {
      organizationId: DEMO_ORG_ID,
      serviceRecordId: wo2.id,
      customerId: customers[1].id,
      invoiceNumber: 'INV-AU-1002',
      subtotal: 490.00,
      taxRate: 10,
      taxAmount: 49.00,
      totalAmount: 539.00,
      status: 'issued',
      invoiceDate: now,
      invoiceDueDate: new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000),
    },
  })

  // 3. Overdue Invoice (Issued 30 days ago, due 14 days ago)
  await prisma.invoice.create({
    data: {
      organizationId: DEMO_ORG_ID,
      serviceRecordId: wo6.id,
      customerId: customers[5].id,
      invoiceNumber: 'INV-AU-1000',
      subtotal: 800.00,
      taxRate: 10,
      taxAmount: 80.00,
      totalAmount: 880.00,
      status: 'issued',
      invoiceDate: thirtyDaysAgo,
      invoiceDueDate: fourteenDaysAgo,
    },
  })
  console.log('  Created 3 realistic invoices: Paid, Unpaid (Issued), and Overdue')

  // 14. Quotes (Draft, Sent, Approved, Declined)
  console.log('Seeding Quotes across all states (Draft, Sent, Approved, Declined)...')
  // Quote 1: DRAFT
  await prisma.quote.create({
    data: {
      quoteNumber: 'QTE-AU-2001',
      title: 'Apex 2" Heavy Duty Lift Kit & All-Terrain Tyres Package',
      description: 'Complete heavy-duty off-road suspension package for Toyota Hilux including front coilovers, rear leaves, greasable shackles and 4x 265/65R18 all-terrain tyres with alignment.',
      status: 'draft',
      validUntil: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      subtotal: 2900.00,
      taxRate: 10,
      taxAmount: 290.00,
      totalAmount: 3190.00,
      notes: 'Prices include fitting, wheel balancing and 4-wheel computerized alignment.',
      organizationId: DEMO_ORG_ID,
      userId: user.id,
      customerId: customers[2].id,
      vehicleId: vehicles[2].id,
      laborItems: {
        create: [
          { description: 'Suspension lift fitment & computerized wheel alignment', hours: 5.0, rate: 140, total: 700.00 },
          { description: 'Tyre fitment, nitrogen fill & dynamic high-speed balancing', hours: 1.5, rate: 140, total: 210.00 },
        ],
      },
      partItems: {
        create: [
          { name: 'Apex Complete 2-Inch Suspension Lift Kit', quantity: 1, unitPrice: 1100.00, total: 1100.00 },
          { name: 'TerraGrip All-Terrain 265/65R18 Tyres', quantity: 4, unitPrice: 222.50, total: 890.00 },
        ],
      },
    },
  })

  // Quote 2: SENT
  await prisma.quote.create({
    data: {
      quoteNumber: 'QTE-AU-2002',
      title: 'Apex Performance Front & Rear Big Brake Upgrade',
      description: '4-Piston front performance calipers, 355mm 2-piece floating slotted rotors, stainless braided brake lines, and racing brake fluid.',
      status: 'sent',
      validUntil: new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000),
      subtotal: 2200.00,
      taxRate: 10,
      taxAmount: 220.00,
      totalAmount: 2420.00,
      notes: 'Includes track-tested bed-in procedure and brake performance certificate.',
      publicToken: 'qte-performance-brake-token-88',
      sharedAt: yesterday,
      organizationId: DEMO_ORG_ID,
      userId: user.id,
      customerId: customers[4].id,
      vehicleId: vehicles[4].id,
      laborItems: {
        create: [
          { description: 'Big brake kit installation, line bleeding & caliper alignment', hours: 4.0, rate: 140, total: 560.00 },
        ],
      },
      partItems: {
        create: [
          { name: 'Apex Gran Turismo Calipers & Slotted Rotors (Front Kit)', quantity: 1, unitPrice: 1450.00, total: 1450.00 },
          { name: 'Stainless Steel Braided Performance Brake Lines', quantity: 1, unitPrice: 190.00, total: 190.00 },
        ],
      },
    },
  })

  // Quote 3: APPROVED
  await prisma.quote.create({
    data: {
      quoteNumber: 'QTE-AU-2003',
      title: 'Timing Belt Kit, Water Pump & Accessory Drive Belts',
      description: 'Replace engine timing belt, tensioner pulley, idler bearings, water pump, thermostat and fresh ethylene glycol coolant.',
      status: 'approved',
      validUntil: new Date(now.getTime() + 21 * 24 * 60 * 60 * 1000),
      subtotal: 1250.00,
      taxRate: 10,
      taxAmount: 125.00,
      totalAmount: 1375.00,
      notes: 'Customer accepted via portal link on 28/11/2026. Scheduled for Bay 2.',
      publicToken: 'qte-timingbelt-demo-approved',
      sharedAt: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000),
      organizationId: DEMO_ORG_ID,
      userId: user.id,
      customerId: customers[5].id,
      vehicleId: vehicles[5].id,
      laborItems: {
        create: [
          { description: 'R&R Front timing cover, belt, water pump and tensioners', hours: 4.5, rate: 140, total: 630.00 },
        ],
      },
      partItems: {
        create: [
          { name: 'Complete Heavy Duty Timing Belt & Water Pump Kit', quantity: 1, unitPrice: 480.00, total: 480.00 },
          { name: 'Premium OAT Long-Life Anti-Freeze Coolant (5L)', quantity: 2, unitPrice: 70.00, total: 140.00 },
        ],
      },
    },
  })

  // Quote 4: DECLINED
  await prisma.quote.create({
    data: {
      quoteNumber: 'QTE-AU-2004',
      title: 'Stainless Steel 3-Inch Cat-Back Performance Exhaust',
      description: 'Mandrel bent 304 stainless steel exhaust with dual polished quad tips and resonator delete pipe.',
      status: 'declined',
      validUntil: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000),
      subtotal: 1700.00,
      taxRate: 10,
      taxAmount: 170.00,
      totalAmount: 1870.00,
      customerMessage: 'Thanks for the quick quote. Going to hold off until tax return next quarter.',
      notes: 'Customer postponed to next financial year.',
      publicToken: 'qte-exhaust-demo-declined',
      sharedAt: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000),
      organizationId: DEMO_ORG_ID,
      userId: user.id,
      customerId: customers[0].id,
      vehicleId: vehicles[0].id,
      laborItems: {
        create: [
          { description: 'Remove factory exhaust and install cat-back system', hours: 2.5, rate: 140, total: 350.00 },
        ],
      },
      partItems: {
        create: [
          { name: 'Apex 3-Inch 304 Stainless Cat-Back System with Quad Tips', quantity: 1, unitPrice: 1350.00, total: 1350.00 },
        ],
      },
    },
  })
  console.log('  Created 4 Quotes representing Draft, Sent, Approved, and Declined')

  // 15. Vehicle Inspections with Photos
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
            notes: 'All 4 tyres measured at 6.5mm evenly across tread.',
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
  console.log('  Created 1 Digital Inspection Template & completed Inspection with photo attachments')

  // 16. Reminders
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
  console.log('  Created 3 active Australian service reminders')

  // 17. Customer Message Threads (SMS)
  console.log('Seeding Customer Messaging Threads...')
  await prisma.smsMessage.createMany({
    data: [
      {
        organizationId: DEMO_ORG_ID,
        customerId: customers[0].id,
        direction: 'outbound',
        fromNumber: '+61 2 9555 0123',
        toNumber: customers[0].phone!,
        body: 'Hi Liam, your Holden Commodore VF SS is ready for collection at Demo WRMS Pro Workshop! Total invoice AU$638.00 paid. Thanks for your business.',
        status: 'delivered',
        createdAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      },
      {
        organizationId: DEMO_ORG_ID,
        customerId: customers[0].id,
        direction: 'inbound',
        fromNumber: customers[0].phone!,
        toNumber: '+61 2 9555 0123',
        body: 'Awesome thanks Dave! I will pop in around 4:30pm to grab the keys.',
        status: 'received',
        createdAt: new Date(now.getTime() - 90 * 60 * 1000),
      },
      {
        organizationId: DEMO_ORG_ID,
        customerId: customers[1].id,
        direction: 'outbound',
        fromNumber: '+61 2 9555 0123',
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
        toNumber: '+61 2 9555 0123',
        body: 'Perfect, please go ahead. Appreciate the quick update!',
        status: 'received',
        createdAt: new Date(now.getTime() - 15 * 60 * 1000),
      },
    ],
  })
  console.log('  Created 4 SMS message interactions')

  // 18. Tyre Hotel
  console.log('Seeding Tyre Hotel Storage...')
  const warehouse = await prisma.tireWarehouse.create({
    data: {
      name: 'WRMS Pro Store — Pyrmont',
      address: 'Bay 4, Unit 3, 18 WRMS Way, Pyrmont NSW 2000',
      organizationId: DEMO_ORG_ID,
      userId: user.id,
      isDefault: true,
    },
  })
  const loc1 = await prisma.tireLocation.create({
    data: {
      code: 'A-01-1',
      zone: 'Zone A',
      rack: '1',
      shelf: 'Tier 1',
      warehouseId: warehouse.id,
      organizationId: DEMO_ORG_ID,
      capacity: 8,
    },
  })
  const loc2 = await prisma.tireLocation.create({
    data: {
      code: 'A-02-2',
      zone: 'Zone A',
      rack: '2',
      shelf: 'Tier 2',
      warehouseId: warehouse.id,
      organizationId: DEMO_ORG_ID,
      capacity: 8,
    },
  })

  await prisma.tireSet.create({
    data: {
      organizationId: DEMO_ORG_ID,
      userId: user.id,
      customerId: customers[0].id,
      vehicleId: vehicles[0].id,
      locationId: loc1.id,
      reference: 'TS-AU-001',
      season: 'summer',
      brand: 'Michelin',
      model: 'Pilot Sport 4S',
      size: '245/40R19',
      quantity: 4,
      withRims: true,
      hasTpms: true,
      status: 'stored',
      notes: 'Condition: Excellent (7.2mm tread depth evenly across all tyres). Stored on factory 19" forged alloys.',
      checkedInAt: new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000),
    },
  })
  await prisma.tireSet.create({
    data: {
      organizationId: DEMO_ORG_ID,
      userId: user.id,
      customerId: customers[1].id,
      vehicleId: vehicles[1].id,
      locationId: loc2.id,
      reference: 'TS-AU-002',
      season: 'all_season',
      brand: 'BFGoodrich',
      model: 'All-Terrain T/A KO2',
      size: '265/65R18',
      quantity: 4,
      withRims: true,
      hasTpms: true,
      status: 'stored',
      notes: 'Condition: Good (8.5mm tread depth). Stored on heavy duty off-road steel wheels.',
      checkedInAt: new Date(now.getTime() - 75 * 24 * 60 * 60 * 1000),
    },
  })
  console.log('  Created 1 Tyre Warehouse, 2 Storage Locations, and 2 Stored Tyre Sets')

  // 19. Published Workshop Educational Blog Posts
  console.log('Seeding Published Educational Blog Posts...')
  await prisma.blogPost.createMany({
    data: [
      {
        organizationId: DEMO_ORG_ID,
        title: 'Top 5 Preventative Maintenance Checks for Sydney Drivers',
        slug: 'top-5-preventative-maintenance-checks-sydney',
        description: 'How stop-start city traffic, harbour humidity, and coastal salt spray affect modern cooling systems, brake rotors, and battery health.',
        content: '<p>Driving in Greater Sydney puts unique stresses on modern vehicles. Between summer heatwaves, heavy Pacific Highway congestion, and coastal sea breezes, regular servicing is crucial to prevent premature component failure.</p><h3>1. Battery & Alternator State of Health</h3><p>High temperatures accelerate electrolyte loss in lead-acid and AGM batteries. Have your battery load tested before extreme weather.</p><h3>2. Brake Fluid Boiling Point Testing</h3><p>Brake fluid is hygroscopic and absorbs moisture over time. We recommend testing boiling points every 12 months to prevent pedal sponginess on steep descents.</p>',
        coverImage: 'https://images.unsplash.com/photo-1486006920555-c77dce18193b?w=800&q=80',
        author: 'WRMS Pro Team',
        status: 'published',
        publishedAt: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000),
        readingMinutes: 4,
      },
      {
        organizationId: DEMO_ORG_ID,
        title: 'Why Modern Turbocharged Engines Demand 100% Synthetic Oil',
        slug: 'modern-turbocharged-engines-synthetic-oil',
        description: 'Understanding thermal breakdown, low-speed pre-ignition (LSPI), and turbocharger bearing lubrication in small-displacement turbo engines.',
        content: '<p>Modern direct-injection turbocharged petrol and diesel engines operate at significantly higher combustion chamber temperatures and pressures than naturally aspirated motors of the past.</p><p>Using conventional mineral or semi-synthetic oil can lead to oil coking inside turbocharger bearing cartridges when the engine is shut down hot.</p>',
        coverImage: 'https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?w=800&q=80',
        author: 'WRMS Pro Team',
        status: 'published',
        publishedAt: new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000),
        readingMinutes: 5,
      },
    ],
  })
  console.log('  Created 2 published educational blog posts with cover images')

  console.log('\n==================================================')
  console.log('Live Demo Account Seeding Successfully Completed!')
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
