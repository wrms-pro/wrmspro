import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { logger } from "@/lib/logger";

const log = logger.child({ component: "db" });

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  let connectionString = process.env.DATABASE_URL || '';
  // Force removal of sslmode from the connection string so `pg` doesn't override our custom ssl object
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
    // AWS RDS uses self-signed certs. If we don't pass this, or if sslmode overrides it, we fail.
    ...(isRemoteDb ? { ssl: { rejectUnauthorized: false } } : {}),
  });
  // An idle client fails on the pool, not on a query, so nothing awaits it.
  // Without a listener Node treats that as an unhandled 'error' event and
  // exits the process. Logged through the structured logger so a connection
  // outage is searchable by component alongside every other server line.
  pool.on("error", (err) => {
    log.error("Idle database client errored", { err });
  });
  const adapter = new PrismaPg(pool);
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const db = globalForPrisma.prisma ?? createPrismaClient();

globalForPrisma.prisma = db;
