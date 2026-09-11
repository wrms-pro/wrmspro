import "dotenv/config";
import { db as prisma } from "../src/lib/db";
import { randomBytes } from "node:crypto";

const USER_ID = "IqcAL6GKoedJNO8Xi6UJkCM5YZqgS9uU";
const ORG_ID = "cmmh0vczm0000oiyan37vuyqf";

async function main() {
  console.log("Starting supplementary seed for top-tier investor demo features...");

  // 1. Labor Presets
  console.log("\nCreating Labor Presets...");
  await prisma.laborPreset.deleteMany({ where: { organizationId: ORG_ID } });
  
  const presets = [
    {
      name: "Standard Oil Change Package",
      description: "Full synthetic oil change including filter and multi-point inspection",
      organizationId: ORG_ID,
      items: {
        create: [
          { description: "Drain oil, replace filter, refill synthetic oil", hours: 0.5, rate: 120 }
        ]
      },
      parts: {
        create: [
          { name: "5W-30 Full Synthetic Motor Oil (Quart)", partNumber: "OIL-5W30-SYN", quantity: 5, unitPrice: 8.50 },
          { name: "Premium Oil Filter", partNumber: "FIL-PREM-01", quantity: 1, unitPrice: 12.00 }
        ]
      },
      userId: USER_ID
    },
    {
      name: "Complete Brake Service (Front)",
      description: "Replace front brake pads and resurface rotors",
      organizationId: ORG_ID,
      items: {
        create: [
          { description: "Remove wheels, inspect calipers, replace pads", hours: 1.5, rate: 120 },
          { description: "Resurface front brake rotors", hours: 1.0, rate: 120 }
        ]
      },
      parts: {
        create: [
          { name: "Ceramic Front Brake Pads (Set)", partNumber: "BRK-CER-F", quantity: 1, unitPrice: 65.00 },
          { name: "Brake Cleaner & Fluid Top-up", partNumber: "BRK-CLN", quantity: 1, unitPrice: 9.50 }
        ]
      },
      userId: USER_ID
    }
  ];

  for (const p of presets) {
    await prisma.laborPreset.create({ data: p });
  }
  console.log(`  Created ${presets.length} labor presets`);

  // 2. Inspection Templates & Inspections
  console.log("\nCreating Inspections...");
  await prisma.inspection.deleteMany({ where: { organizationId: ORG_ID } });
  await prisma.inspectionTemplate.deleteMany({ where: { organizationId: ORG_ID } });

  const template = await prisma.inspectionTemplate.create({
    data: {
      name: "75-Point Comprehensive Vehicle Health Check",
      description: "Our signature multi-point inspection for all vehicles",
      organizationId: ORG_ID,
      sections: {
        create: [
          {
            name: "Under the Hood",
            sortOrder: 0,
            items: {
              create: [
                { name: "Engine Oil Level & Condition", inputType: "status", sortOrder: 0 },
                { name: "Brake Fluid Level", inputType: "status", sortOrder: 1 },
                { name: "Coolant Level & Protection", inputType: "status", sortOrder: 2 },
                { name: "Battery Health & Terminals", inputType: "status", sortOrder: 3 },
                { name: "Air Filter Condition", inputType: "status", sortOrder: 4 }
              ]
            }
          },
          {
            name: "Exterior & Underbody",
            sortOrder: 1,
            items: {
              create: [
                { name: "Wiper Blades", inputType: "status", sortOrder: 0 },
                { name: "Exterior Lights (Headlights, Brakelights, Turn Signals)", inputType: "status", sortOrder: 1 },
                { name: "Exhaust System & Leaks", inputType: "status", sortOrder: 2 },
                { name: "Suspension Components (Struts, Shocks, Bushings)", inputType: "status", sortOrder: 3 }
              ]
            }
          },
          {
            name: "Brakes & Tires",
            sortOrder: 2,
            items: {
              create: [
                { name: "Front Brake Pad Wear", inputType: "measurement", sortOrder: 0 },
                { name: "Rear Brake Pad Wear", inputType: "measurement", sortOrder: 1 },
                { name: "Tire Tread Depth (All 4)", inputType: "measurement", sortOrder: 2 },
                { name: "Tire Pressure Check & Adjust", inputType: "status", sortOrder: 3 }
              ]
            }
          }
        ]
      }
    },
    include: { sections: { include: { items: true } } }
  });

  // Fetch some service records to attach inspections to
  const completedRecords = await prisma.serviceRecord.findMany({
    where: { organizationId: ORG_ID, status: "completed", vehicleId: { not: null } },
    take: 5
  });

  for (let i = 0; i < completedRecords.length; i++) {
    const sr = completedRecords[i];
    await prisma.inspection.create({
      data: {
        serviceRecords: { connect: { id: sr.id } },
        vehicleId: sr.vehicleId!,
        templateId: template.id,
        organizationId: ORG_ID,
        status: "completed",
        items: {
          create: template.sections.flatMap(sec => sec.items.map(item => ({
            templateItemId: item.id,
            status: item.inputType === "status" ? (i % 3 === 0 && item.sortOrder === 0 ? "attention" : "good") : undefined,
            measurement: item.inputType === "measurement" ? (item.name.includes("Brake") ? "5mm" : "6/32") : null,
            notes: i % 3 === 0 && item.sortOrder === 0 ? "Requires immediate attention. Showing severe signs of wear." : ""
          })))
        }
      }
    });
  }
  console.log(`  Created 1 Inspection Template and 5 completed Inspections`);

  // 3. Invoices and Payments
  console.log("\nCreating Invoices & Payments for completed jobs...");
  await prisma.payment.deleteMany({ where: { invoice: { organizationId: ORG_ID } } });
  await prisma.invoice.deleteMany({ where: { organizationId: ORG_ID } });

  let invoiceCount = 0;
  let paymentCount = 0;
  
  for (const sr of completedRecords) {
    const parts = await prisma.servicePart.findMany({ where: { serviceRecordId: sr.id } });
    const labor = await prisma.serviceLabor.findMany({ where: { serviceRecordId: sr.id } });
    
    const subtotal = parts.reduce((acc, p) => acc + p.total, 0) + labor.reduce((acc, l) => acc + l.total, 0);
    if (subtotal === 0) continue;
    
    const tax = Math.round(subtotal * 0.08 * 100) / 100;
    const total = subtotal + tax;
    
    const invoice = await prisma.invoice.create({
      data: {
        organizationId: ORG_ID,
        serviceRecordId: sr.id,
        number: `INV-${1000 + invoiceCount}`,
        subtotal,
        taxTotal: tax,
        total,
        amountDue: i % 2 === 0 ? 0 : total,
        status: i % 2 === 0 ? "paid" : "sent",
        issuedAt: new Date(Date.now() - Math.random() * 7 * 24 * 60 * 60 * 1000),
        dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
      }
    });
    
    if (invoice.status === "paid") {
      await prisma.payment.create({
        data: {
          invoiceId: invoice.id,
          amount: total,
          method: "credit_card",
          reference: `ch_${randomBytes(8).toString('hex')}`,
          date: new Date(invoice.issuedAt.getTime() + 2 * 60 * 60 * 1000)
        }
      });
      paymentCount++;
    }
    invoiceCount++;
  }
  console.log(`  Created ${invoiceCount} Invoices and ${paymentCount} Payments to populate dashboard revenue metrics`);

  // 4. Tire Hotel
  console.log("\nCreating Tire Hotel entries...");
  await prisma.tireSet.deleteMany({ where: { organizationId: ORG_ID } });
  await prisma.tireLocation.deleteMany({ where: { organizationId: ORG_ID } });
  await prisma.tireWarehouse.deleteMany({ where: { organizationId: ORG_ID } });

  const warehouse = await prisma.tireWarehouse.create({
    data: { name: "Main Storage Facility", address: "123 Back Alley, Storage Unit B", organizationId: ORG_ID }
  });
  
  const loc1 = await prisma.tireLocation.create({ data: { warehouseId: warehouse.id, aisle: "A", rack: "1", shelf: "Top", organizationId: ORG_ID } });
  const loc2 = await prisma.tireLocation.create({ data: { warehouseId: warehouse.id, aisle: "A", rack: "2", shelf: "Bottom", organizationId: ORG_ID } });

  const vehicles = await prisma.vehicle.findMany({ where: { organizationId: ORG_ID }, take: 2 });
  if (vehicles.length > 0) {
    await prisma.tireSet.create({
      data: {
        organizationId: ORG_ID,
        customerId: vehicles[0].customerId,
        vehicleId: vehicles[0].id,
        locationId: loc1.id,
        season: "winter",
        brand: "Michelin",
        model: "X-Ice Snow",
        size: "225/45R17",
        treadDepth: "7/32",
        condition: "good",
        status: "stored",
        storedAt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) // Stored 3 months ago
      }
    });
    await prisma.tireSet.create({
      data: {
        organizationId: ORG_ID,
        customerId: vehicles[1].customerId,
        vehicleId: vehicles[1].id,
        locationId: loc2.id,
        season: "summer",
        brand: "Pirelli",
        model: "P Zero",
        size: "255/35R19",
        treadDepth: "5/32",
        condition: "fair",
        status: "stored",
        storedAt: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000)
      }
    });
    console.log(`  Created 1 Tire Warehouse, 2 Locations, and 2 Stored Tire Sets`);
  }

  // 5. Purchase Orders
  console.log("\nCreating Purchase Orders...");
  await prisma.purchaseOrder.deleteMany({ where: { organizationId: ORG_ID } });
  const suppliers = await prisma.supplier.findMany({ where: { organizationId: ORG_ID }, take: 2 });
  
  if (suppliers.length > 0) {
    const po1 = await prisma.purchaseOrder.create({
      data: {
        organizationId: ORG_ID,
        supplierId: suppliers[0].id,
        number: "PO-2026-001",
        status: "received",
        total: 250.00,
        expectedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        lines: {
          create: [
            { description: "Synthetic Oil 5W-30 Bulk", quantity: 10, unitPrice: 15.00, total: 150.00 },
            { description: "Premium Oil Filters", quantity: 10, unitPrice: 10.00, total: 100.00 }
          ]
        }
      }
    });
    const po2 = await prisma.purchaseOrder.create({
      data: {
        organizationId: ORG_ID,
        supplierId: suppliers[1].id,
        number: "PO-2026-002",
        status: "ordered",
        total: 1200.00,
        expectedAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
        lines: {
          create: [
            { description: "All-Terrain Tires Set of 4", quantity: 4, unitPrice: 250.00, total: 1000.00 },
            { description: "Brake Rotors (Heavy Duty)", quantity: 2, unitPrice: 100.00, total: 200.00 }
          ]
        }
      }
    });
    console.log(`  Created 2 Purchase Orders (1 received, 1 ordered)`);
  }

  console.log("\nSupplementary seed complete! The application is now fully populated with top-tier data for the investor demo.");
}

main().catch(console.error).finally(() => prisma.$disconnect());
