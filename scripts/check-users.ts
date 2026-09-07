import { db as prisma } from '../src/lib/db';

async function main() {
  const users = await prisma.user.findMany({
    include: {
      accounts: true,
      organizationMembers: true,
    }
  });
  console.log(JSON.stringify(users, null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
