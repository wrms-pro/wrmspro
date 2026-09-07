import { db as prisma } from '../src/lib/db';

async function main() {
  const user = await prisma.user.findFirst({ where: { email: 'admin@wrms-pro.com' } });
  if (user) {
    await prisma.organizationMember.upsert({
      where: {
        userId_organizationId: {
          userId: user.id,
          organizationId: 'cmmh0vczm0000oiyan37vuyqf'
        }
      },
      create: {
        userId: user.id,
        organizationId: 'cmmh0vczm0000oiyan37vuyqf',
        role: 'owner'
      },
      update: {
        role: 'owner'
      }
    });
    console.log('Added to demo org!');
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
