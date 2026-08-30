import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

import { Pool } from "pg";

function createPrismaClient() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    connectionTimeoutMillis: 15000,  // increased from 5s to 15s
    idleTimeoutMillis: 60000,         // increased from 30s to 60s
    keepAlive: true,                  // keep connections alive
    keepAliveInitialDelayMillis: 10000,
  });
  // Log pool errors so they surface in dev logs instead of silently crashing
  pool.on('error', (err) => {
    console.error('[pg-pool] idle client error', err)
  })
  const adapter = new PrismaPg(pool);
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const db = globalForPrisma.prisma ?? createPrismaClient();

globalForPrisma.prisma = db;
