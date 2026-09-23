import { config } from 'dotenv';
config({ path: '.env' });

import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Missing DATABASE_URL");

  // Create Prisma client with the pg adapter
  const adapter = new PrismaPg({
    connectionString: url,
    ssl: url.includes('localhost') ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 5000,
    max: 2,
    idleTimeoutMillis: 10_000,
    maxLifetimeSeconds: 300,
  });

  const db = new PrismaClient({ adapter });

  try {
    const email = 'satyamkla07@gmail.com';
    
    const user = await db.user.findUnique({
      where: { email },
      include: { organizationMembers: true }
    });

    console.log('User:', user?.id, user?.email);

    let orgId = null;
    if (user && user.organizationMembers.length > 0) {
      orgId = user.organizationMembers[0].organizationId;
      console.log('Org ID:', orgId);
    } else {
      console.log('No organization found for user');
      return;
    }

    const plans = await db.subscriptionPlan.findMany();
    console.log('Available plans:', plans.map(p => p.name));

    let smallPlan = plans.find(p => p.name.toLowerCase().includes('small'));
    if (!smallPlan) {
      console.log('Small plan not found, creating it...');
      smallPlan = await db.subscriptionPlan.create({
        data: {
          name: 'Small',
          stripePriceId: process.env.STRIPE_SMALL_PRICE_ID || 'price_mock_small',
          price: 29.99,
          interval: 'month',
          maxMembers: 5,
        }
      });
    }

    console.log('Found small plan:', smallPlan.id);

    const now = new Date();
    const trialEnd = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

    const subscription = await db.subscription.upsert({
      where: { organizationId: orgId },
      update: {
        planId: smallPlan.id,
        status: 'active',
        currentPeriodStart: now,
        currentPeriodEnd: trialEnd,
        cancelAtPeriodEnd: false,
      },
      create: {
        organizationId: orgId,
        planId: smallPlan.id,
        status: 'active',
        currentPeriodStart: now,
        currentPeriodEnd: trialEnd,
        cancelAtPeriodEnd: false,
      }
    });

    console.log('Subscription updated/created successfully:', subscription.id);
  } finally {
    await db.$disconnect();
  }
}

main().catch(console.error);
