import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const email = 'satyamkla07@gmail.com';
  
  const user = await prisma.user.findUnique({
    where: { email },
    include: { organizationMembers: true }
  });

  console.log('User:', user);

  if (user) {
    const orgId = user.organizationMembers[0]?.organizationId;
    console.log('Org ID:', orgId);
  }

  const plans = await prisma.subscriptionPlan.findMany();
  console.log('Plans:', plans);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
