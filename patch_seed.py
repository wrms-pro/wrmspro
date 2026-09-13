import re

with open("prisma/seed_dummy_data.ts", "r", encoding="utf-8") as f:
    content = f.read()

# Replace Demo Auto Workshop with Hire Car Marketplace
content = content.replace('"Demo Auto Workshop"', '"Hire Car Marketplace"')

# Insert AppSettings for company info around line 840
insert_settings = """
    prisma.appSetting.upsert({
      where: { organizationId_key: { organizationId: ORG_ID, key: "workshop.address" } },
      create: { organizationId: ORG_ID, key: "workshop.address", value: "100 George Street, Sydney NSW 2000, Australia", userId: USER_ID },
      update: { value: "100 George Street, Sydney NSW 2000, Australia" },
    }),
    prisma.appSetting.upsert({
      where: { organizationId_key: { organizationId: ORG_ID, key: "workshop.email" } },
      create: { organizationId: ORG_ID, key: "workshop.email", value: "support@hirecarmarketplace.com.au", userId: USER_ID },
      update: { value: "support@hirecarmarketplace.com.au" },
    }),
    prisma.appSetting.upsert({
      where: { organizationId_key: { organizationId: ORG_ID, key: "workshop.phone" } },
      create: { organizationId: ORG_ID, key: "workshop.phone", value: "0434 930 437", userId: USER_ID },
      update: { value: "0434 930 437" },
    }),
    prisma.appSetting.upsert({
      where: { organizationId_key: { organizationId: ORG_ID, key: "invoice.orgNumber" } },
      create: { organizationId: ORG_ID, key: "invoice.orgNumber", value: "ABN 65 123 456 789", userId: USER_ID },
      update: { value: "ABN 65 123 456 789" },
    }),
"""

content = content.replace('prisma.appSetting.upsert({\n      where: { organizationId_key: { organizationId: ORG_ID, key: "maintenance.enabled" } },', insert_settings + '    prisma.appSetting.upsert({\n      where: { organizationId_key: { organizationId: ORG_ID, key: "maintenance.enabled" } },')

with open("prisma/seed_dummy_data.ts", "w", encoding="utf-8") as f:
    f.write(content)

print("seed script updated")
