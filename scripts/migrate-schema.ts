import fs from 'fs';

let schema = fs.readFileSync('prisma/schema.prisma', 'utf8');

const invoiceModel = `
model Invoice {
  id              String    @id @default(cuid())
  invoiceNumber   String?
  status          String    @default("draft")

  subtotal        Decimal   @default(0) @db.Decimal(19, 4)
  taxRate         Decimal   @default(0) @db.Decimal(19, 4)
  taxAmount       Decimal   @default(0) @db.Decimal(19, 4)
  taxInclusive    Boolean   @default(false)
  totalAmount     Decimal   @default(0) @db.Decimal(19, 4)

  invoiceDate     DateTime?
  invoiceDueDate  DateTime?

  discountType    String?
  discountValue   Decimal   @default(0) @db.Decimal(19, 4)
  discountAmount  Decimal   @default(0) @db.Decimal(19, 4)
  manuallyPaid    Boolean   @default(false)

  publicToken     String?   @unique
  viewCount       Int       @default(0)
  lastViewedAt    DateTime?

  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt

  organizationId  String
  organization    Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)

  serviceRecordId String    @unique
  serviceRecord   ServiceRecord @relation(fields: [serviceRecordId], references: [id], onDelete: Cascade)

  customerId      String?
  customer        Customer? @relation(fields: [customerId], references: [id], onDelete: SetNull)

  payments        Payment[]

  @@index([organizationId])
  @@index([serviceRecordId])
  @@index([customerId])
  // Enforce unique invoice numbers within an organization
  @@unique([organizationId, invoiceNumber])
  @@map("invoices")
}
`;

// Add Invoice model
if (!schema.includes('model Invoice')) {
  schema = schema + '\n' + invoiceModel;
}

// Add invoice relation to ServiceRecord
if (!schema.includes('invoice        Invoice?')) {
  schema = schema.replace('  payments       Payment[]', '  payments       Payment[]\n  invoice        Invoice?');
}

if (!schema.includes('invoiceId       String?')) {
  schema = schema.replace('  serviceRecordId String', '  serviceRecordId String?\n  invoiceId       String?\n  invoice         Invoice?      @relation(fields: [invoiceId], references: [id], onDelete: Cascade)');
}

fs.writeFileSync('prisma/schema.prisma', schema);
console.log('Schema updated.');
