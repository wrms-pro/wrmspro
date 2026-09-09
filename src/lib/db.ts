import { PrismaClient } from "@prisma/client";
import { logger } from "@/lib/logger";

const log = logger.child({ component: "db" });

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  console.log('Initializing Prisma Client with Pg Adapter');
  let url = process.env.DATABASE_URL || '';
  
  if (url && url.includes('sslmode=')) {
    url = url.replace(/([&?]sslmode=[^&]+)/g, '');
  }

  const { Pool } = require('pg');
  const { PrismaPg } = require('@prisma/adapter-pg');

  const pool = new Pool({
    connectionString: url,
    ...(url && !url.includes('localhost') && !url.includes('127.0.0.1') ? { ssl: { rejectUnauthorized: false } } : {})
  });
  
  const adapter = new PrismaPg(pool);

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  });
}

export const db = new Proxy({} as PrismaClient, {
  get(target, prop) {
    if (!globalForPrisma.prisma) {
      globalForPrisma.prisma = createPrismaClient();
    }
    return (globalForPrisma.prisma as any)[prop];
  }
});
