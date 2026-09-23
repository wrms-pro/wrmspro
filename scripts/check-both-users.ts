import { Pool } from 'pg'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import 'dotenv/config'

const connectionString = process.env.DATABASE_URL
const pool = new Pool({ connectionString })
const adapter = new PrismaPg(pool)
const prisma = new PrismaClient({ adapter })

async function main() {
  const user1 = await prisma.user.findUnique({ where: { email: 'ybikash919@gmail.com' } })
  const user2 = await prisma.user.findUnique({ where: { email: 'ybikas919@gmail.com' } })
  
  console.log('ybikash919@gmail.com:', user1 ? `Found (isSuperAdmin: ${user1.isSuperAdmin})` : 'Not Found')
  console.log('ybikas919@gmail.com:', user2 ? `Found (isSuperAdmin: ${user2.isSuperAdmin})` : 'Not Found')
}

main().catch(console.error).finally(() => prisma.$disconnect())
