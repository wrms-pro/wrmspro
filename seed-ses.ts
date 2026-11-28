import { PrismaClient } from './src/generated/prisma'

const prisma = new PrismaClient()

async function main() {
  const settings = [
    { key: 'email.provider', value: 'ses' },
    { key: 'ses.accessKeyId', value: process.env.AWS_ACCESS_KEY_ID || '' },
    { key: 'ses.secretAccessKey', value: process.env.AWS_SECRET_ACCESS_KEY || '' },
    { key: 'ses.region', value: 'us-east-1' },
    { key: 'ses.fromEmail', value: 'admin.car365@gmail.com' },
    { key: 'ses.fromName', value: 'WRMS Pro' },
  ]

  for (const setting of settings) {
    if (!setting.value) {
      console.warn(`Skipping ${setting.key} because value is empty`)
      continue
    }
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: { value: setting.value },
      create: { key: setting.key, value: setting.value },
    })
    // biome-ignore lint/suspicious/noConsole: CLI script output
    console.log(`Upserted ${setting.key}`)
  }

  // biome-ignore lint/suspicious/noConsole: CLI script output
  console.log('Amazon SES configuration successfully applied.')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
