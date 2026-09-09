import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { logger } from "@/lib/logger";
import { generatedEnv } from "./env";

const log = logger.child({ component: "db" });

// AWS Amplify Next.js 14 SSR Lambda workaround:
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
  try {
    const fs = require('fs');
    const path = require('path');
    const dotenv = require('dotenv');
    const envPath = path.join(process.cwd(), '.env.production');
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
      console.log('Successfully loaded .env.production at runtime');
    }
  } catch (e) {
    console.warn('Could not load .env.production dynamically:', e);
  }

  let connectionString = process.env.DATABASE_URL || generatedEnv.DATABASE_URL || '';
  if (connectionString.includes('sslmode=')) {
    connectionString = connectionString.replace(/([&?]sslmode=[^&]+)/g, '');
  }

  const isRemoteDb =
    connectionString &&
    !connectionString.includes("localhost") &&
    !connectionString.includes("127.0.0.1");

  // Force parse the connection string to guarantee PG uses the correct host
  let parsedUrl: URL | undefined;
  try {
    if (connectionString) {
      parsedUrl = new URL(connectionString);
    }
  } catch (e) {
    console.error("Failed to parse connection string:", e);
  }

  const pool = new Pool({
    ...(parsedUrl ? {
      user: parsedUrl.username,
      password: parsedUrl.password,
      host: parsedUrl.hostname,
      port: parseInt(parsedUrl.port || "5432", 10),
      database: parsedUrl.pathname.replace(/^\//, ''),
    } : { connectionString }),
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

