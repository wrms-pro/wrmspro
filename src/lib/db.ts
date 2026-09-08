import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { logger } from "@/lib/logger";

const log = logger.child({ component: "db" });

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  const dbUrl = process.env.DATABASE_URL || '';
  
  let host, port, user, password, database;
  let isRemoteDb = false;

  if (dbUrl) {
    try {
      const parsed = new URL(dbUrl);
      host = parsed.hostname;
      port = parseInt(parsed.port || '5432', 10);
      user = parsed.username;
      password = parsed.password;
      database = parsed.pathname.slice(1);
      
      isRemoteDb = host !== 'localhost' && host !== '127.0.0.1';
    } catch (err) {
      console.warn("Could not parse DATABASE_URL", err);
    }
  }

  const pool = new Pool({
    host,
    port,
    user,
    password,
    database,
    max: 10,
    connectionTimeoutMillis: 15000,
    idleTimeoutMillis: 60000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    // AWS RDS requires SSL but uses self-signed certs. By parsing manually we guarantee `pg` respects this.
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
