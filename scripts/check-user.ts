import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { Pool } from 'pg'
import * as dotenv from 'dotenv'

// Load environment variables
dotenv.config()

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Missing DATABASE_URL");

  const adapter = new PrismaPg({
    connectionString: url,
    ssl: url.includes('localhost') ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 5000,
    max: 2,
    idleTimeoutMillis: 10_000,
    maxLifetimeSeconds: 300,
  });
  const db = new PrismaClient({ adapter })

  const email = 'ybikas919@gmail.com'
  console.log(`Checking user: ${email}`)

  const user = await db.user.findUnique({
    where: { email },
    include: {
      organizationMembers: {
        include: {
          organization: true
        }
      }
    }
  })

  if (!user) {
    console.log(`User not found: ${email}`)
    process.exit(0)
  }

  console.log('User found:')
  console.log(`ID: ${user.id}`)
  console.log(`Email: ${user.email}`)
  console.log(`isSuperAdmin: ${user.isSuperAdmin}`)
  console.log(`Email Verified: ${user.emailVerified}`)
  console.log(`Organizations: ${user.organizationMembers.length}`)

  for (const member of user.organizationMembers) {
    console.log(`  - Org ID: ${member.organizationId}, Role: ${member.role}, Name: ${member.organization.name}`)
  }
}

main()
  .catch(console.error)
  .finally(() => process.exit(0))
