import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { logger } from "@/lib/logger";

const log = logger.child({ component: "db" });

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  // AWS RDS uses a self-signed certificate chain. The pg module's TLS
  // is separate from Node.js's native TLS, so NODE_TLS_REJECT_UNAUTHORIZED
  // does NOT work. We must pass ssl options directly to the Pool.
  const isRemoteDb =
    process.env.DATABASE_URL &&
    !process.env.DATABASE_URL.includes("localhost") &&
    !process.env.DATABASE_URL.includes("127.0.0.1");

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    connectionTimeoutMillis: 15000,  // increased from 5s to 15s
    idleTimeoutMillis: 60000,         // increased from 30s to 60s
    keepAlive: true,                  // keep connections alive
    keepAliveInitialDelayMillis: 10000,
    // Accept self-signed certs from AWS RDS in production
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
