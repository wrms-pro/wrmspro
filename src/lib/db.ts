import { PrismaClient } from "@prisma/client";
import { logger } from "@/lib/logger";
import { generatedEnv } from "./env";

const log = logger.child({ component: "db" });

// AWS Amplify Next.js SSR Lambda workaround:
// Ensure process.env is populated immediately upon module import
if (typeof process !== 'undefined' && process.env) {
  for (const [key, val] of Object.entries(generatedEnv)) {
    if (val && !process.env[key]) {
      process.env[key] = val;
    }
  }
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  let url = process.env.DATABASE_URL || generatedEnv.DATABASE_URL || '';
  
  if (!url) {
    console.error('[FATAL] DATABASE_URL is missing or empty in createPrismaClient!');
    throw new Error('[FATAL] DATABASE_URL is missing or empty!');
  }
  
  try {
    const u = new URL(url);
    console.log(`[DB] Initializing Prisma with Pg Adapter -> host: ${u.hostname}, port: ${u.port || 5432}, db: ${u.pathname}`);
  } catch (e) {
    console.log('[DB] Initializing Prisma with Pg Adapter');
  }
  
  if (url.includes('sslmode=')) {
    url = url.replace(/([&?]sslmode=[^&]+)/g, '');
  }

  const { Pool } = require('pg');
  const { PrismaPg } = require('@prisma/adapter-pg');

  const pool = new Pool({
    connectionString: url,
    ssl: url.includes('localhost') || url.includes('127.0.0.1') ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 5000,
  });
  
  const adapter = new PrismaPg(pool);

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  });
}

export const db = new Proxy({} as PrismaClient, {
  get(target, prop) {
    const currentUrl = process.env.DATABASE_URL || generatedEnv.DATABASE_URL || '';
    if (!globalForPrisma.prisma || (globalForPrisma as any)._cachedUrl !== currentUrl) {
      if (currentUrl) {
        globalForPrisma.prisma = createPrismaClient();
        (globalForPrisma as any)._cachedUrl = currentUrl;
      } else if (!globalForPrisma.prisma) {
        globalForPrisma.prisma = createPrismaClient();
      }
    }
    return (globalForPrisma.prisma as any)[prop];
  }
});

