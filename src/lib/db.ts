import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { logger } from "@/lib/logger";

const log = logger.child({ component: "db" });

// AWS Amplify Next.js 14 SSR Lambda workaround:
let generatedEnv: Record<string, string> = {};
try {
  const envModule = require('./env');
  generatedEnv = envModule.generatedEnv || {};
} catch (e) {
  // env.ts might not exist locally
}

// Inject generated environment variables into process.env
Object.entries(generatedEnv).forEach(([key, val]) => {
  if (val && !process.env[key]) {
    process.env[key] = val;
  }
});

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

