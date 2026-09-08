import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { logger } from "@/lib/logger";

const log = logger.child({ component: "db" });

// AWS Amplify Next.js 14 SSR Lambda workaround:
// Manually load .env.production because Amplify's custom handler bypasses loadEnvConfig
// and Webpack doesn't string-replace process.env inside node_modules (Prisma).
try {
  const fs = require('fs');
  const path = require('path');
  const envPath = path.join(process.cwd(), '.env.production');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf-8');
    content.split('\n').forEach((line: string) => {
      const match = line.match(/^([^=]+)=(.*)$/);
      if (match) {
        const key = match[1].trim();
        const val = match[2].trim();
        // Remove quotes if present
        const cleanVal = val.replace(/^["'](.*)["']$/, '$1');
        if (!process.env[key]) {
          process.env[key] = cleanVal;
        }
      }
    });
  }
} catch (e) {
  // Ignore
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  let connectionString = process.env.DATABASE_URL || '';
  if (connectionString.includes('sslmode=')) {
    connectionString = connectionString.replace(/([&?]sslmode=[^&]+)/g, '');
  }

  const isRemoteDb =
    connectionString &&
    !connectionString.includes("localhost") &&
    !connectionString.includes("127.0.0.1");

  const pool = new Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 15000,
    idleTimeoutMillis: 60000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    ...(isRemoteDb ? { ssl: { rejectUnauthorized: false } } : {}),
  });

  pool.on("error", (err) => {
    log.error("Idle database client errored", { err });
  });

  const adapter = new PrismaPg(pool);
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  });
}

export const db = globalForPrisma.prisma ?? createPrismaClient();

globalForPrisma.prisma = db;

