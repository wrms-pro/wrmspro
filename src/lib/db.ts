import { PrismaClient } from "@/generated/prisma/client";
import { logger } from "@/lib/logger";

const log = logger.child({ component: "db" });

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  let dbUrl = process.env.DATABASE_URL || '';
  
  // AWS RDS uses self-signed certificates. By appending sslmode=no-verify, we instruct the Prisma Rust Engine
  // to connect over TLS but skip certificate chain validation. This bypasses the node.js `pg` TLS issues.
  if (dbUrl && !dbUrl.includes('localhost') && !dbUrl.includes('127.0.0.1')) {
    if (!dbUrl.includes('sslmode=')) {
      dbUrl += dbUrl.includes('?') ? '&sslmode=no-verify' : '?sslmode=no-verify';
    }
  }

  return new PrismaClient({
    datasources: {
      db: {
        url: dbUrl,
      },
    },
    log:
      process.env.NODE_ENV === "development"
        ? ["query", "error", "warn"]
        : ["error"],
  });
}

export const db = globalForPrisma.prisma ?? createPrismaClient();

globalForPrisma.prisma = db;
